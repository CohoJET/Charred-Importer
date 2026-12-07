$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$outputDirectory = Join-Path $projectRoot 'dist'
New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
$moduleManifest = Get-Content -LiteralPath (Join-Path $projectRoot 'module.json') -Raw | ConvertFrom-Json
$archivePath = Join-Path $outputDirectory "charred-importer-$($moduleManifest.version).zip"
$sourcePaths = @('module.json', 'scripts', 'styles', 'README.md', 'LICENSE') | ForEach-Object { Join-Path $projectRoot $_ }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$packageFiles = foreach ($sourcePath in $sourcePaths) {
    $sourceEntry = Get-Item -LiteralPath $sourcePath
    if ($sourceEntry.PSIsContainer) { Get-ChildItem -LiteralPath $sourcePath -File -Recurse } else { $sourceEntry }
}
$archiveStream = [System.IO.File]::Open($archivePath, [System.IO.FileMode]::Create)
try {
    $archive = [System.IO.Compression.ZipArchive]::new($archiveStream, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($packageFile in $packageFiles) {
            # ZIP entry names must use forward slashes for Linux/macOS Foundry hosts.
            $entryName = $packageFile.FullName.Substring($projectRoot.Length + 1).Replace('\', '/')
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $packageFile.FullName, $entryName) | Out-Null
        }
    } finally { $archive.Dispose() }
} finally { $archiveStream.Dispose() }
Write-Output $archivePath
