#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
output_dir="${1:-${project_dir}/build}"
mkdir -p "$output_dir"
output_dir="$(cd "$output_dir" && pwd)"

archive="${output_dir}/DoVuiKCN.xcarchive"
xcodebuild -quiet \
  -project "${project_dir}/DoVuiKCN.xcodeproj" \
  -scheme DoVuiKCN \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$archive" \
  CODE_SIGNING_ALLOWED=NO \
  archive

app="${archive}/Products/Applications/DoVuiKCN.app"
info="${app}/Info.plist"
minimum_os="$(/usr/libexec/PlistBuddy -c 'Print :MinimumOSVersion' "$info")"
platform="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleSupportedPlatforms:0' "$info")"
if [[ "$minimum_os" != "16.0" || "$platform" != "iPhoneOS" ]]; then
  echo "Expected an iPhone app with minimum iOS 16.0, got $platform $minimum_os." >&2
  exit 1
fi
xcrun lipo "${app}/DoVuiKCN" -verify_arch arm64

staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT
mkdir "${staging}/Payload"
ditto "$app" "${staging}/Payload/DoVuiKCN.app"
ipa="${output_dir}/DoVuiKCN-iPhone-iOS16-unsigned.ipa"
ditto -c -k --keepParent "${staging}/Payload" "$ipa"
unzip -tq "$ipa"
echo "Built unsigned IPA: $ipa (iOS ${minimum_os}+, arm64)"
