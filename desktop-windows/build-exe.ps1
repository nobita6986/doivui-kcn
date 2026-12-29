[CmdletBinding()]
param(
    [string]$OutputDirectory = (Join-Path $PSScriptRoot '..\dist'),
    [string]$DotNet = 'dotnet'
)

$ErrorActionPreference = 'Stop'
$project = Join-Path $PSScriptRoot 'DoVuiKCN.csproj'
$publishDirectory = Join-Path $PSScriptRoot 'build\portable'

& $DotNet publish $project --configuration Release --output $publishDirectory --nologo
if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed (exit code $LASTEXITCODE)." }

$file = Get-Item -LiteralPath (Join-Path $publishDirectory 'DoVuiKCN-LIVEStudio-Windows-x64.exe')
$output = New-Item -ItemType Directory -Path $OutputDirectory -Force
$destination = Join-Path $output.FullName ($file.BaseName + '-unsigned.exe')
Copy-Item -LiteralPath $file.FullName -Destination $destination
Write-Output $destination
