# Opt-in local workaround for the observed Chrome recording encoder frame loss.
# Run after starting ConnectVee. Uses a separate browser profile, so existing
# browser processes, sessions, settings and authentication remain untouched.
param(
    [string]$Url = 'http://localhost:5173',
    [string]$ChromePath = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $ChromePath -PathType Leaf)) {
    throw "Chrome not found. Specify -ChromePath."
}
$profile = Join-Path $env:LOCALAPPDATA 'ConnectVee\RecordingBrowser'
& $ChromePath "--user-data-dir=$profile" '--disable-accelerated-video-encode' '--disable-gpu' $Url
