export const SITE_URL = "https://mymaclab.com";
export const GITHUB_REPO = "ChromaDiv/mac-remote";
export const GITHUB_URL = `https://github.com/${GITHUB_REPO}`;
export const RELEASES_URL = `${GITHUB_URL}/releases`;
export const CHANGELOG_URL = `${GITHUB_URL}/blob/main/CHANGELOG.md`;
export const DOCS_URL = `${GITHUB_URL}/tree/main/docs`;
export const TROUBLESHOOTING_URL = `${GITHUB_URL}/blob/main/docs/troubleshooting.md`;
/** The phone app (a Home Screen web app). */
export const PHONE_APP_URL = "https://mac-remote.macremote-signal.workers.dev";
export const DEMO_URL = `${PHONE_APP_URL}/?mock`;

export const MAC_COMMAND = `curl -fsSL ${PHONE_APP_URL}/install.sh | sh`;
export const WINDOWS_COMMAND = `irm ${PHONE_APP_URL}/install.ps1 | iex`;

const download = (file: string) => `${RELEASES_URL}/latest/download/${file}`;
export const DOWNLOADS = {
  macArm: download("DeskRemote-macos-arm64.zip"),
  macIntel: download("DeskRemote-macos-x86_64.zip"),
  windows: download("DeskRemote-windows-x64.zip"),
  checksums: download("SHA256SUMS.txt"),
};
