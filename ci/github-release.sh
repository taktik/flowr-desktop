#!/usr/bin/env bash
# The GitHub release of the package.json version: v<version> on base. Any other branch gets a test release per
# commit, test-<branch>-<commit>, so each push builds again; delete test drafts by hand.
#   github-release.sh missing <name>...  prints the names the release doesn't hold yet
#   github-release.sh upload <file>...   uploads the files it doesn't hold, creating the release as a draft if needed
# A published release counts as complete: CI only fills drafts, so it never adds files after a person published.
# A draft made for another commit (an earlier build of the same version) is reset to this commit before uploading,
# so every file of a release comes from the commit its tag will point at.
# Needs gcloud, curl, and BRANCH_NAME, COMMIT_SHA and PROJECT_ID from Cloud Build.
set -euo pipefail

repo='taktik/flowr-desktop'
api="https://api.github.com/repos/$repo"
command -v jq >/dev/null || { apt-get -qq update && apt-get -qq install -y jq >/dev/null; }

# The first "version" in package.json is the package's own; the cloud-sdk image has no node.
version=$(grep -m1 -oE '"version": *"[^"]+"' package.json | cut -d'"' -f4)
if [ "$BRANCH_NAME" = 'base' ]; then tag="v$version"; else tag="test-${BRANCH_NAME//\//-}-${COMMIT_SHA:0:7}"; fi

# Read here rather than through availableSecrets: a secret missing there would stop the whole build, the .deb included.
if ! token=$(gcloud secrets versions access latest --secret=flowr-desktop-github-token --project "$PROJECT_ID"); then
    echo "Publishing to GitHub needs the secret flowr-desktop-github-token in $PROJECT_ID, readable by this build's service account (README § Packages on CI)" >&2
    exit 1
fi
# Time limits: a stalled GitHub must not hold the build until its 1 h timeout.
github() { curl -sSf --connect-timeout 10 --max-time 60 -H "Authorization: Bearer $token" -H 'Accept: application/vnd.github+json' "$@"; }
upload_asset() {
    curl -sSf --connect-timeout 10 --max-time 900 -H "Authorization: Bearer $token" -H 'Content-Type: application/octet-stream' \
        -X POST -T "$1" "https://uploads.github.com/repos/$repo/releases/$id/assets?name=$(basename "$1")" >/dev/null
}

# A draft has no tag yet, so /releases/tags/<tag> can't find it: look through the list instead. Two builds at once
# can each create a draft for the same tag; every build then uses the oldest one.
find_release() { github "$api/releases?per_page=100" | jq -c --arg tag "$tag" 'map(select(.tag_name == $tag)) | min_by(.id) // empty'; }
release=$(find_release)
is_published() { [ -n "$release" ] && [ "$(jq -r .draft <<<"$release")" = 'false' ]; }
is_other_commit() { ! is_published && [ -n "$release" ] && [ "$(jq -r .target_commitish <<<"$release")" != "$COMMIT_SHA" ]; }
# An upload cut short leaves an asset that isn't "uploaded": it doesn't count, and upload replaces it.
holds() {
    is_published && return 0
    is_other_commit && return 1
    [ -n "$release" ] && jq -e --arg name "$1" 'any(.assets[]; .name == $name and .state == "uploaded")' <<<"$release" >/dev/null
}

case "$1" in
    missing)
        shift
        for name in "$@"; do holds "$name" || echo "$name"; done
        ;;
    upload)
        shift
        if is_published; then echo "The release $tag is already published: nothing uploaded"; exit 0; fi
        if [ -z "$release" ]; then
            body=$(jq -n --arg tag "$tag" --arg sha "$COMMIT_SHA" '{tag_name: $tag, target_commitish: $sha, name: $tag, draft: true}')
            created=$(github -X POST "$api/releases" -d "$body")
            # The list may not show the new draft yet: only a strictly older draft wins.
            oldest=$(find_release)
            if [ -n "$oldest" ] && [ "$(jq -r .id <<<"$oldest")" -lt "$(jq -r .id <<<"$created")" ]; then
                github -X DELETE "$api/releases/$(jq -r .id <<<"$created")" >/dev/null
                release=$oldest
                echo "Another build created the draft release $tag first: using it"
            else
                release=$created
                echo "Created the draft release $tag"
            fi
        fi
        if is_other_commit; then
            for asset in $(jq -r '.assets[].id' <<<"$release"); do github -X DELETE "$api/releases/assets/$asset" >/dev/null; done
            release=$(github -X PATCH "$api/releases/$(jq -r .id <<<"$release")" -d "$(jq -n --arg sha "$COMMIT_SHA" '{target_commitish: $sha}')")
            echo "The draft release $tag was for another commit: emptied and moved to $COMMIT_SHA"
        fi
        id=$(jq -r .id <<<"$release")
        for file in "$@"; do
            name=$(basename "$file")
            if holds "$name"; then echo "$name is already on the release $tag"; continue; fi
            for broken in $(jq -r --arg name "$name" '.assets[] | select(.name == $name) | .id' <<<"$release"); do
                github -X DELETE "$api/releases/assets/$broken" >/dev/null
            done
            if ! upload_asset "$file"; then
                # Another build may have uploaded the same file meanwhile (HTTP 422): that's fine.
                release=$(find_release)
                holds "$name" || { echo "Upload of $name to the release $tag failed" >&2; exit 1; }
            fi
            echo "$name uploaded to the release $tag"
        done
        ;;
    *)
        echo "Usage: $0 missing <name>... | upload <file>..." >&2
        exit 1
        ;;
esac
