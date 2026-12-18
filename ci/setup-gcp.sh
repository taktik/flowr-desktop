#!/usr/bin/env bash
# One-time GCP setup of the Windows and GitHub CI steps (README § Packages on CI): the bucket, the VM's service
# account, the secrets and the access rights. Run it logged in to gcloud with an account allowed to manage IAM,
# buckets and secrets in the project. Re-running it keeps what exists.
#   ci/setup-gcp.sh [project] [user:<email>]
# Without a user, it asks for each missing secret's value. With one, it creates the secrets empty and lets that
# person add the values (gcloud secrets versions add <secret> --data-file=-), so no token passes between people.
set -euo pipefail

project=${1:-taktik-dev}
value_adder=${2:-}
region='europe-west1'
bucket="gs://$project-flowr-desktop-windows-ci"
vm_account_name='flowr-desktop-windows-vm'
vm_account="$vm_account_name@$project.iam.gserviceaccount.com"
cloud_build="$(gcloud projects describe "$project" --format 'value(projectNumber)')@cloudbuild.gserviceaccount.com"

# One folder per build, deleted after it; the lifecycle rule removes what a build cut short leaves behind.
if ! gcloud storage buckets describe "$bucket" --project "$project" >/dev/null 2>&1; then
    gcloud storage buckets create "$bucket" --project "$project" --location "$region" --uniform-bucket-level-access
fi
lifecycle=$(mktemp)
echo '{"rule": [{"action": {"type": "Delete"}, "condition": {"age": 1}}]}' > "$lifecycle"
gcloud storage buckets update "$bucket" --project "$project" --lifecycle-file "$lifecycle"
rm "$lifecycle"

if ! gcloud iam service-accounts describe "$vm_account" --project "$project" >/dev/null 2>&1; then
    gcloud iam service-accounts create "$vm_account_name" --project "$project" --display-name 'flowr-desktop Windows CI VM'
fi

# The value is typed without echo and stored without a trailing newline.
create_secret() {
    if gcloud secrets describe "$1" --project "$project" >/dev/null 2>&1; then
        echo "Secret $1 exists: kept"
    elif [ -n "$value_adder" ]; then
        gcloud secrets create "$1" --project "$project" --replication-policy automatic
    fi
    if [ -n "$value_adder" ]; then
        gcloud secrets add-iam-policy-binding "$1" --project "$project" --member "$value_adder" \
            --role roles/secretmanager.secretVersionAdder --condition None >/dev/null
        echo "$value_adder can add the value of $1"
        return
    fi
    gcloud secrets describe "$1" --project "$project" >/dev/null 2>&1 && return
    local value
    read -rsp "$2: " value
    echo
    printf '%s' "$value" | gcloud secrets create "$1" --project "$project" --replication-policy automatic --data-file=-
}
create_secret flowr-desktop-github-token 'GitHub token (fine-grained, taktik/flowr-desktop, Contents: Read and write)'
create_secret castlabs-evs-username 'castlabs EVS account name'
create_secret castlabs-evs-password 'castlabs EVS password'

grant_secret() {
    gcloud secrets add-iam-policy-binding "$1" --project "$project" --member "serviceAccount:$2" \
        --role roles/secretmanager.secretAccessor --condition None >/dev/null
}
for secret in ci-repo-username ci-repo-password castlabs-evs-username castlabs-evs-password; do
    grant_secret "$secret" "$vm_account"
done
grant_secret flowr-desktop-github-token "$cloud_build"

for account in "$vm_account" "$cloud_build"; do
    gcloud storage buckets add-iam-policy-binding "$bucket" --member "serviceAccount:$account" \
        --role roles/storage.objectAdmin >/dev/null
done
gcloud projects add-iam-policy-binding "$project" --member "serviceAccount:$cloud_build" \
    --role roles/compute.instanceAdmin.v1 --condition None >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$vm_account" --project "$project" \
    --member "serviceAccount:$cloud_build" --role roles/iam.serviceAccountUser >/dev/null

echo
echo 'Done. For build-manager-config, on the flowr-desktop branch entry:'
echo "  _WIN_BUCKET: \"${bucket#gs://}\""
echo "  _WIN_VM_SERVICE_ACCOUNT: \"$vm_account\""
echo 'Then make the VM image: ci/windows-image/create.sh'
