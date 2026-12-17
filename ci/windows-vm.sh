#!/usr/bin/env bash
# Cloud Build step: builds the standard and Widevine Windows packages on a temporary Compute Engine VM
# (ci/windows-build.ps1 is its startup script), then uploads to the Nexus raw repository the ones it lacks
# for the package.json version. Cloud Build has no Windows workers, and the native add-ons only compile on Windows.
set -euo pipefail

missing=()
for name in WIN_NEXUS_URL WIN_BUCKET WIN_VM_SERVICE_ACCOUNT WIN_ZONE WIN_MACHINE_TYPE; do
    [ -n "${!name:-}" ] || missing+=("_$name")
done
if [ ${#missing[@]} -gt 0 ]; then
    echo "_BUILD_WINDOWS is 'true', but these substitutions are empty: ${missing[*]} (README § Windows packages on CI)" >&2
    exit 1
fi

version=$(python3 -c 'import json; print(json.load(open("package.json"))["version"])')
nexus="${WIN_NEXUS_URL%/}/$version"
files=()
for variant in '' '-widevine'; do
    for ext in exe zip; do
        files+=("flowr-desktop-$version-win-x64$variant.$ext")
    done
done

to_publish=()
for file in "${files[@]}"; do
    status=$(curl -s -o /dev/null -w '%{http_code}' -u "$REPO_USERNAME:$REPO_PASSWORD" "$nexus/$file")
    case "$status" in
        200) echo "$file is already on Nexus" ;;
        404) to_publish+=("$file") ;;
        *) echo "Nexus answered HTTP $status for $nexus/$file" >&2; exit 1 ;;
    esac
done
if [ ${#to_publish[@]} -eq 0 ]; then
    echo "Nexus has every Windows package of $version: nothing to build"
    exit 0
fi

vm="flowr-desktop-win-${BUILD_ID:0:8}"
folder="gs://$WIN_BUCKET/$BUILD_ID"
cleanup() {
    gcloud compute instances delete "$vm" --project "$PROJECT_ID" --zone "$WIN_ZONE" --quiet || true
    gcloud storage rm --recursive "$folder" --quiet || true
}
trap cleanup EXIT

gcloud storage cp windows-source.zip "$folder/source.zip"
# --max-run-duration deletes the VM even when Cloud Build kills this step before the trap runs.
gcloud compute instances create "$vm" \
    --project "$PROJECT_ID" --zone "$WIN_ZONE" --machine-type "$WIN_MACHINE_TYPE" \
    --image-project windows-cloud --image-family windows-2022 \
    --boot-disk-size 100GB --boot-disk-type pd-balanced \
    --service-account "$WIN_VM_SERVICE_ACCOUNT" --scopes cloud-platform \
    --max-run-duration 3h --instance-termination-action DELETE \
    --metadata-from-file windows-startup-script-ps1=ci/windows-build.ps1 \
    --metadata "flowr-build-prefix=$folder,flowr-secrets-project=$PROJECT_ID"

print_vm_log() {
    gcloud compute instances get-serial-port-output "$vm" --project "$PROJECT_ID" --zone "$WIN_ZONE" 2>/dev/null |
        grep -E 'windows-startup-script|GCEMetadataScripts' | tail -n 200 || true
}

result=''
for _ in $(seq 1 170); do
    sleep 60
    if result=$(gcloud storage cat "$folder/result" 2>/dev/null); then break; fi
    if ! gcloud compute instances describe "$vm" --project "$PROJECT_ID" --zone "$WIN_ZONE" --format 'value(status)' >/dev/null 2>&1; then
        echo "The VM $vm is gone before it wrote a result" >&2
        exit 1
    fi
done
print_vm_log
if [ "$result" != 'done' ]; then
    echo "Windows build: ${result:-no result after 170 min}" >&2
    exit 1
fi

mkdir -p dist-windows
gcloud storage cp "$folder/dist/*" dist-windows/
for file in "${to_publish[@]}"; do
    curl -sSf -u "$REPO_USERNAME:$REPO_PASSWORD" --upload-file "dist-windows/$file" "$nexus/$file"
    echo "$file published to $nexus/"
done
