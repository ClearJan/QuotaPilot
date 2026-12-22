#!/bin/bash
# Build a local, ad-hoc signed macOS app and disk image with its WidgetKit extension.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p release .build
version=$(node -p 'require("./package.json").version')
bundle_version=$(node -p 'require("./package.json").version.split("-")[0]')
arch=$(uname -m)
binary=src-tauri/target/release/bundle/macos/QuotaPilot.app
targets=("$arch")
if [[ "$*" == *--universal* ]]; then
  targets=(arm64 x86_64)
  arch=universal
fi
if [[ "$*" != *--package-only* ]]; then
  npm run tauri build -- --bundles app --no-sign
  if [[ "$arch" == universal ]]; then
    cross=x86_64
    if [[ "$(uname -m)" == x86_64 ]]; then cross=aarch64; fi
    cargo build --release --locked --manifest-path src-tauri/Cargo.toml --target "$cross-apple-darwin" --features tauri/custom-protocol
  fi
fi
stage=$(mktemp -d .build/macos.XXXXXXXX)
app="$stage/QuotaPilot.app"
ditto "$binary" "$app"
if [[ "$arch" == universal ]]; then
  cross=x86_64
  if [[ "$(uname -m)" == x86_64 ]]; then cross=aarch64; fi
  lipo -create src-tauri/target/release/QuotaPilot "src-tauri/target/$cross-apple-darwin/release/QuotaPilot" -output "$app/Contents/MacOS/QuotaPilot"
fi
widget="$app/Contents/PlugIns/QuotaPilotWidget.appex"
mkdir -p "$widget/Contents/MacOS" .build/swift-modules
binaries=()
for target in "${targets[@]}"; do
  out=".build/QuotaPilotWidget-$target"
  swiftc -O -parse-as-library -application-extension -target "$target-apple-macosx14.0" \
    -sdk "$(xcrun --show-sdk-path)" -module-cache-path "$PWD/.build/swift-modules" \
    -framework SwiftUI -framework WidgetKit -framework Foundation \
    -Xlinker -e -Xlinker _NSExtensionMain macos/Widget/QuotaPilotWidget.swift -o "$out"
  binaries+=("$out")
done
lipo -create "${binaries[@]}" -output "$widget/Contents/MacOS/QuotaPilotWidget"
cat > "$widget/Contents/Info.plist" << PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleDisplayName</key><string>QuotaPilot</string>
<key>CFBundleName</key><string>QuotaPilotWidget</string>
<key>CFBundleExecutable</key><string>QuotaPilotWidget</string>
<key>CFBundleIdentifier</key><string>com.opensource.geminiquota.widget</string>
<key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
<key>CFBundlePackageType</key><string>XPC!</string>
<key>CFBundleShortVersionString</key><string>$bundle_version</string>
<key>CFBundleVersion</key><string>$bundle_version</string>
<key>CFBundleSupportedPlatforms</key><array><string>MacOSX</string></array>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSExtension</key><dict><key>NSExtensionPointIdentifier</key><string>com.apple.widgetkit-extension</string></dict>
</dict></plist>
PLIST
codesign --force --sign - --timestamp=none --entitlements macos/Widget/widget.entitlements "$widget"
codesign --force --sign - --timestamp=none "$app"
codesign --verify --deep --strict "$app"
ln -s /Applications "$stage/Applications"
trap 'if [[ -L "$stage/Applications" ]]; then unlink "$stage/Applications"; fi' EXIT
output="release/QuotaPilot-$version-macOS-$arch.dmg"
hdiutil create -quiet -ov -fs HFS+ -volname QuotaPilot -srcfolder "$stage" -format UDZO "$output"
hdiutil verify -quiet "$output"
ditto "$app" release/QuotaPilot.app
echo "$output"
