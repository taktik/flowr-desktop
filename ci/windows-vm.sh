#!/usr/bin/env bash
# Cloud Build step: builds the standard and Widevine Windows packages on a temporary Compute Engine VM
# (ci/windows-build.ps1 is its startup script), then uploads to the GitHub release the ones it lacks
# (ci/github-release.sh). Cloud Build has no Windows workers, and the native add-ons only compile on Windows.
set -euo pipefail

missing=()
for name in WIN_BUCKET WIN_VM_SERVICE_ACCOUNT WIN_ZONE WIN_MACHINE_TYPE; do
    [ -n "${!name:-}" ] || missing+=("_$name")
done
if [ ${#missing[@]} -gt 0 ]; then
    echo "The Windows build needs these substitutions, which are empty: ${missing[*]} (README § Packages on CI)" >&2
    exit 1
fi

# The first "version" in package.json is the package's own; the cloud-sdk image has no node or python3.
version=$(grep -m1 -oE '"version": *"[^"]+"' package.json | cut -d'"' -f4)
files=()
for variant in '' '-widevine'; do
    for ext in exe zip; do
        files+=("flowr-desktop-$version-win-x64$variant.$ext")
    done
done

missing_files=$(ci/github-release.sh missing "${files[@]}")
if [ -z "$missing_files" ]; then
    echo "The GitHub release has every Windows package of $version: nothing to build"
    exit 0
fi

# fetch-checkout wrote the build's start time. Keep 15 min of the 1 h timeout (cloudbuild.yaml) for the download,
# the uploads and the cleanup, and don't start a VM that can't finish in what's left.
deadline=$(( $(cat build-start) + 3600 - 15 * 60 ))
minutes_left=$(( (deadline - $(date +%s)) / 60 ))
if [ "$minutes_left" -lt 25 ]; then
    echo "Only $minutes_left min left of the build's 1 h: not enough for the Windows build (about 25 min)" >&2
    exit 1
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
    --image-project "$PROJECT_ID" --image-family flowr-desktop-windows-builder \
    --boot-disk-size 50GB --boot-disk-type pd-balanced \
    --service-account "$WIN_VM_SERVICE_ACCOUNT" --scopes cloud-platform \
    --max-run-duration "$((minutes_left + 5))m" --instance-termination-action DELETE \
    --metadata-from-file windows-startup-script-ps1=ci/windows-build.ps1 \
    --metadata "flowr-build-prefix=$folder,flowr-secrets-project=$PROJECT_ID"

vm_log() {
    gcloud compute instances get-serial-port-output "$vm" --project "$PROJECT_ID" --zone "$WIN_ZONE" 2>/dev/null |
        grep -E 'windows-startup-script|GCEMetadataScripts' || true
}

result=''
while [ "$(date +%s)" -lt "$deadline" ]; do
    sleep 60
    if result=$(gcloud storage cat "$folder/result" 2>/dev/null); then break; fi
    # Any other error (an API hiccup) is retried at the next round.
    describe_error=$(gcloud compute instances describe "$vm" --project "$PROJECT_ID" --zone "$WIN_ZONE" 2>&1 >/dev/null) || true
    if grep -c 'was not found' <<<"$describe_error" >/dev/null; then
        echo "The VM $vm is gone before it wrote a result" >&2
        exit 1
    fi
    # The script writes its result last, so a finished script without one was cut short (a reboot, for one).
    if vm_log | grep -c 'Finished running startup scripts' >/dev/null; then
        result=$(gcloud storage cat "$folder/result" 2>/dev/null) || true
        break
    fi
done
vm_log | tail -n 200
gcloud compute instances delete "$vm" --project "$PROJECT_ID" --zone "$WIN_ZONE" --quiet || true
result=${result%$'\r'}
if [ "$result" != 'done' ]; then
    echo "Windows build: ${result:-the VM wrote no result in time}" >&2
    exit 1
fi

mkdir -p dist-windows
gcloud storage cp "$folder/dist/*" dist-windows/
ci/github-release.sh upload "${files[@]/#/dist-windows/}"
