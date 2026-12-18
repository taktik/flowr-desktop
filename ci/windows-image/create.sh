#!/usr/bin/env bash
# Builds the Compute Engine image the Windows CI build boots from: a VM runs setup.ps1, which ends with
# GCESysprep, and its disk becomes the newest image of the family flowr-desktop-windows-builder; older ones
# are deleted. Run it by hand when the tools in setup.ps1 need updating, logged in to gcloud with an account
# allowed to create VMs and images in the project. Takes about 30 min.
#   ci/windows-image/create.sh [project] [zone]
set -euo pipefail

project=${1:-taktik-dev}
zone=${2:-europe-west1-b}
family='flowr-desktop-windows-builder'
name="$family-$(date +%Y%m%d-%H%M)"
here=$(dirname "$0")

cleanup() { gcloud compute instances delete "$name" --project "$project" --zone "$zone" --quiet 2>/dev/null || true; }
trap cleanup EXIT

gcloud compute instances create "$name" \
    --project "$project" --zone "$zone" --machine-type n2-standard-4 \
    --image-project windows-cloud --image-family windows-2022-core \
    --boot-disk-size 50GB --boot-disk-type pd-balanced \
    --max-run-duration 2h --instance-termination-action DELETE \
    --metadata-from-file "windows-startup-script-ps1=$here/setup.ps1"

# The serial port can't be read once the VM is stopped, so the setup's result is read while it runs.
setup_done=''
status=''
for _ in $(seq 1 100); do
    sleep 60
    log=$(gcloud compute instances get-serial-port-output "$name" --project "$project" --zone "$zone" 2>/dev/null || true)
    if grep -c 'flowr-image-setup: failed' <<<"$log" >/dev/null; then
        grep 'windows-startup-script' <<<"$log" | tail -n 100
        echo 'The image setup failed: no image created' >&2
        exit 1
    fi
    if grep -c 'flowr-image-setup: done' <<<"$log" >/dev/null; then setup_done=yes; fi
    status=$(gcloud compute instances describe "$name" --project "$project" --zone "$zone" --format 'value(status)')
    if [ "$status" = 'TERMINATED' ]; then break; fi
done
if [ "$status" != 'TERMINATED' ] || [ -z "$setup_done" ]; then
    echo "The VM $name didn't finish its setup and sysprep within 100 min (status $status): no image created" >&2
    exit 1
fi

gcloud compute images create "$name" --project "$project" --family "$family" \
    --source-disk "$name" --source-disk-zone "$zone" --storage-location "${zone%-*}"
gcloud compute images list --project "$project" --filter "family=$family AND name!=$name" --format 'value(name)' |
    while read -r old; do gcloud compute images delete "$old" --project "$project" --quiet; done
echo "Image $name created, family $family"
