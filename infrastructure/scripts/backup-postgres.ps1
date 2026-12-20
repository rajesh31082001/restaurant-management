param(
  [string]$ContainerName = "restro-postgres",
  [string]$Database = "restro_management",
  [string]$Username = "restro_user",
  [string]$OutputDir = "e:\rajesh\restaurant-management\infrastructure\backups"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $OutputDir)) {
  New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$backupFile = Join-Path $OutputDir "restro_$timestamp.dump"

Write-Host "Creating compressed PostgreSQL backup from container '$ContainerName'..."
$containerDumpPath = "/tmp/restro_$timestamp.dump"

docker exec $ContainerName pg_dump -U $Username -d $Database -Fc -f $containerDumpPath
if ($LASTEXITCODE -ne 0) {
  throw "pg_dump failed inside container $ContainerName"
}

try {
  docker cp "${ContainerName}:${containerDumpPath}" $backupFile
  if ($LASTEXITCODE -ne 0) {
    throw "docker cp failed retrieving $containerDumpPath"
  }
} finally {
  docker exec $ContainerName rm -f $containerDumpPath | Out-Null
}

$hash = (Get-FileHash -Path $backupFile -Algorithm SHA256).Hash
"$hash  $(Split-Path -Leaf $backupFile)" | Out-File -FilePath "$backupFile.sha256" -Encoding ascii

Write-Host "Backup created: $backupFile"
Write-Host "SHA256: $hash"
Get-Item $backupFile | Select-Object Name, Length, LastWriteTime
