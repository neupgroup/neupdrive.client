#!/usr/bin/env sh
set -eu

# Shows the platform selector syntax.
print_usage() {
  printf 'Usage: %s usage=<platform>\n' "$0" >&2
  printf 'Supported platforms are listed in package.json under sdkPlatforms.\n' >&2
}

# Prunes the SDK source and package manifest to the selected platform.
keep_platform() {
  sdk_root="$1"
  platform="$2"

  node - "$sdk_root" "$platform" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');

const sdkRoot = process.argv[2];
const platform = process.argv[3];
const packagePath = path.join(sdkRoot, 'package.json');
const manifest = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
const platforms = manifest.sdkPlatforms;

if (!platforms || !Object.hasOwn(platforms, platform)) {
  const available = platforms ? Object.keys(platforms).join(', ') : '(none configured)';
  console.error(`Unsupported usage: ${platform}`);
  console.error(`Configured platforms: ${available}`);
  process.exit(2);
}

const selected = platforms[platform];
const entry = selected.entry || `${platform}/index.ts`;
if (!fs.existsSync(path.join(sdkRoot, entry))) {
  console.error(`Missing entry point for ${platform}: ${entry}`);
  process.exit(2);
}

for (const name of Object.keys(platforms)) {
  if (name !== platform) {
    fs.rmSync(path.join(sdkRoot, name), { recursive: true, force: true });
    console.log(`Removed ${name} implementation`);
  }
}

manifest.exports = { [`./${platform}`]: `./${entry}` };
manifest.dependencies = selected.dependencies || {};
manifest.peerDependencies = selected.peerDependencies || {};
if (selected.peerDependenciesMeta && Object.keys(selected.peerDependenciesMeta).length) {
  manifest.peerDependenciesMeta = selected.peerDependenciesMeta;
} else {
  delete manifest.peerDependenciesMeta;
}
delete manifest.sdkPlatforms;

fs.writeFileSync(packagePath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Kept ${platform} implementation`);
NODE
}

# Removes common generated dependency, build, and cache artifacts.
clean_generated_files() {
  sdk_root="$1"
  for path in \
    "$sdk_root/node_modules" \
    "$sdk_root/dist" \
    "$sdk_root/coverage" \
    "$sdk_root/.expo" \
    "$sdk_root/.turbo"; do
    if [ -e "$path" ]; then
      rm -rf -- "$path"
      printf 'Removed %s\n' "$path"
    fi
  done

  find "$sdk_root" -type f -name '*.tsbuildinfo' -delete
}

# Validates the usage argument and runs the platform-specific cleanup.
main() {
  if [ "$#" -ne 1 ]; then
    print_usage
    exit 2
  fi

  case "$1" in
    usage=*) platform=${1#usage=} ;;
    *)
      print_usage
      exit 2
      ;;
  esac

  if [ -z "$platform" ]; then
    print_usage
    exit 2
  fi

  sdk_root="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
  keep_platform "$sdk_root" "$platform"
  clean_generated_files "$sdk_root"
}

main "$@"
