# E2E User ID Verification Script
# Brings up dependencies, builds SDK, and verifies user_id flows through to ClickHouse.
# Run from repo root: .\scripts\e2e-user-id-verification.ps1

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path "$root\package.json")) {
    $root = $PSScriptRoot
}
Set-Location $root

Write-Host "`n=== E2E User ID Verification ===" -ForegroundColor Cyan
Write-Host "Working directory: $root`n"

# Step 1: Build
Write-Host "Step 1: Building packages..." -ForegroundColor Yellow
pnpm install 2>$null
pnpm build
if ($LASTEXITCODE -ne 0) { throw "Build failed" }
Write-Host "Build OK`n" -ForegroundColor Green

# Step 2: Start Docker
Write-Host "Step 2: Starting Docker services..." -ForegroundColor Yellow
docker compose up -d
Start-Sleep -Seconds 5

# Step 3: Health check
Write-Host "Step 3: Health check..." -ForegroundColor Yellow
$health = Invoke-RestMethod -Uri "http://localhost:3100/health" -Method Get -ErrorAction SilentlyContinue
if (-not $health) {
    Write-Host "Ingest API not ready. Retrying in 5s..." -ForegroundColor Yellow
    Start-Sleep -Seconds 5
    $health = Invoke-RestMethod -Uri "http://localhost:3100/health" -Method Get
}
Write-Host "API OK: $($health | ConvertTo-Json -Compress)`n" -ForegroundColor Green

# Step 4: Run migration (add user_id column if upgrading)
Write-Host "Step 4: Running user_id migration..." -ForegroundColor Yellow
docker compose exec -T clickhouse clickhouse-client --query "ALTER TABLE sehmat_events ADD COLUMN IF NOT EXISTS user_id String DEFAULT '' AFTER session_id" 2>$null
Write-Host "Migration OK (or column already exists)`n" -ForegroundColor Green

# Step 5: Send test event with user_id
Write-Host "Step 5: Sending test event with user_id..." -ForegroundColor Yellow
$body = @(
    @{
        exp_id = "sample-quiz"
        session_id = "e2e-test-session"
        user_id = "e2e-test-user-123"
        event_category = "INTERACTION"
        event_action = "e2e_verification"
        payload = @{}
        timestamp = [long]([DateTime]::UtcNow - [DateTime]::new(1970,1,1)).TotalMilliseconds
    }
) | ConvertTo-Json -Depth 5
$resp = Invoke-RestMethod -Uri "http://localhost:3100/v1/ingest" -Method Post `
    -Headers @{ "Content-Type" = "application/json"; "Authorization" = "Bearer test-key" } `
    -Body $body
Write-Host "Ingest API accepted: $($resp.accepted) events`n" -ForegroundColor Green

# Step 6: Wait for worker to process
Write-Host "Step 6: Waiting for worker to process (5s)..." -ForegroundColor Yellow
Start-Sleep -Seconds 5

# Step 7: Query ClickHouse for user_id
Write-Host "Step 7: Querying ClickHouse for user_id..." -ForegroundColor Yellow
$query = "SELECT event_category, event_action, session_id, user_id FROM sehmat_events ORDER BY timestamp DESC LIMIT 5"
$result = docker compose exec -T clickhouse clickhouse-client --query $query
Write-Host "`nClickHouse result:" -ForegroundColor Cyan
Write-Host $result
Write-Host ""

if ($result -match "e2e-test-user-123") {
    Write-Host "SUCCESS: user_id verified in ClickHouse!" -ForegroundColor Green
} else {
    Write-Host "WARNING: user_id not found in result. Check worker logs." -ForegroundColor Yellow
}

Write-Host "`n=== E2E Verification Complete ===" -ForegroundColor Cyan
Write-Host "`nNext steps:" -ForegroundColor White
Write-Host "  1. Open http://localhost:3100/examples/test-embed.html (if dev-server is used)"
Write-Host "  2. Or: pnpm dev:local then open http://localhost:3100/examples/test-embed.html"
Write-Host "  3. Click 'Start Quiz' to fire events from the sample quiz"
Write-Host "  4. Query: docker compose exec clickhouse clickhouse-client --query `"SELECT event_action, user_id, session_id FROM sehmat_events`""
Write-Host ""
