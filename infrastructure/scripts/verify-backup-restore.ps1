param(
  [string]$ContainerName = "restro-postgres",
  [string]$SourceDatabase = "restro_management",
  [string]$Username = "restro_user",
  [string]$BackupFile = ""
)

$ErrorActionPreference = "Stop"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$backupsDir = Join-Path (Split-Path -Parent $scriptDir) "backups"

if (-not $BackupFile) {
  & (Join-Path $scriptDir "backup-postgres.ps1") `
    -ContainerName $ContainerName `
    -Database $SourceDatabase `
    -Username $Username `
    -OutputDir $backupsDir
  $latest = Get-ChildItem -Path $backupsDir -Filter "*.dump" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $latest) {
    throw "No backup dump file found after backup execution."
  }
  $BackupFile = $latest.FullName
}

if (-not (Test-Path $BackupFile)) {
  throw "Backup file not found: $BackupFile"
}

$shaFile = "$BackupFile.sha256"
if (Test-Path $shaFile) {
  $expectedHash = ((Get-Content $shaFile -Raw).Trim() -split "\s+")[0]
  $actualHash = (Get-FileHash -Path $BackupFile -Algorithm SHA256).Hash
  if ($expectedHash -ne $actualHash) {
    throw "Checksum mismatch! Expected $expectedHash, got $actualHash"
  }
  Write-Host "SHA256 checksum verified: $actualHash"
}

$verifyDb = "restro_restore_verify_$(Get-Date -Format 'yyyyMMddHHmmss')"
$containerDumpPath = "/tmp/$(Split-Path -Leaf $BackupFile)"

Write-Host "Creating isolated verification database '$verifyDb'..."
docker exec $ContainerName psql -U $Username -d postgres -c "CREATE DATABASE $verifyDb;" | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw "Failed to create temporary verification database $verifyDb"
}

try {
  docker cp $BackupFile "${ContainerName}:${containerDumpPath}" | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to copy backup into container"
  }

  docker exec $ContainerName pg_restore -U $Username -d $verifyDb --no-owner --no-acl $containerDumpPath
  if ($LASTEXITCODE -ne 0) {
    throw "pg_restore failed into $verifyDb"
  }

  $tables = @("restaurants", "branches", "users", "menus", "menu_items", "_prisma_migrations")
  foreach ($tbl in $tables) {
    $srcCount = (docker exec $ContainerName psql -U $Username -d $SourceDatabase -t -A -c "SELECT count(*) FROM $tbl;").Trim()
    $dstCount = (docker exec $ContainerName psql -U $Username -d $verifyDb -t -A -c "SELECT count(*) FROM $tbl;").Trim()
    Write-Host ("Table {0,-20} source={1,-6} restored={2,-6}" -f $tbl, $srcCount, $dstCount)
    if ($srcCount -ne $dstCount) {
      throw "Row count mismatch on table ${tbl}: source=$srcCount vs restored=$dstCount"
    }
  }

  Write-Host "BACKUP & RESTORE VERIFICATION PASSED cleanly for $BackupFile"
} finally {
  docker exec $ContainerName rm -f $containerDumpPath | Out-Null
  docker exec $ContainerName psql -U $Username -d postgres -c "DROP DATABASE IF EXISTS $verifyDb;" | Out-Null
}
