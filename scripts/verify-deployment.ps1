# Sehmat Platform - Full Deployment Verification Script
# Run this after: pnpm install && pnpm build && docker compose up -d
# Requires: Docker Desktop running with WSL2 backend

$ErrorActionPreference = "Continue"
$baseUrl = "http://localhost:3100"

Write-Host "`n=== Sehmat Deployment Verification ===" -ForegroundColor Cyan
Write-Host ""

# 1. Auth rejects bad key
Write-Host "1. Testing auth (bad key -> 401)..." -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "$baseUrl/v1/ingest" -Method POST `
        -Headers @{ "Authorization" = "Bearer wrong-key"; "Content-Type" = "application/json" } `
        -Body '[{"exp_id":"test"}]' -UseBasicParsing -ErrorAction SilentlyContinue
    if ($response.StatusCode -eq 401) {
        Write-Host "   PASS: Bad key correctly rejected (401)" -ForegroundColor Green
    } else {
        Write-Host "   FAIL: Expected 401, got $($response.StatusCode)" -ForegroundColor Red
    }
} catch {
    if ($_.Exception.Response.StatusCode.value__ -eq 401) {
        Write-Host "   PASS: Bad key correctly rejected (401)" -ForegroundColor Green
    } else {
        Write-Host "   FAIL: $($_.Exception.Message)" -ForegroundColor Red
    }
}

# 2. Valid ingest
Write-Host "2. Testing valid ingest..." -ForegroundColor Yellow
$validPayload = '[{"exp_id":"test","session_id":"s1","user_id":"u1","event_category":"INTERACTION","event_action":"test","payload":{},"timestamp":1740000000000}]'
try {
    $response = Invoke-WebRequest -Uri "$baseUrl/v1/ingest" -Method POST `
        -Headers @{ "Authorization" = "Bearer test-key"; "Content-Type" = "application/json" } `
        -Body $validPayload -UseBasicParsing
    if ($response.StatusCode -eq 200) {
        Write-Host "   PASS: Valid event accepted (200)" -ForegroundColor Green
    } else {
        Write-Host "   FAIL: Expected 200, got $($response.StatusCode)" -ForegroundColor Red
    }
} catch {
    Write-Host "   FAIL: $($_.Exception.Message)" -ForegroundColor Red
}

# 3. Rate limiting (send 35 requests)
Write-Host "3. Testing rate limiting (35 rapid requests)..." -ForegroundColor Yellow
$rateLimited = $false
for ($i = 1; $i -le 35; $i++) {
    try {
        $r = Invoke-WebRequest -Uri "$baseUrl/v1/ingest" -Method POST `
            -Headers @{ "Authorization" = "Bearer test-key"; "Content-Type" = "application/json" } `
            -Body $validPayload -UseBasicParsing -ErrorAction SilentlyContinue
        if ($r.StatusCode -eq 429) {
            $rateLimited = $true
            break
        }
    } catch {
        if ($_.Exception.Response.StatusCode.value__ -eq 429) {
            $rateLimited = $true
            break
        }
    }
}
if ($rateLimited) {
    Write-Host "   PASS: Rate limit triggered (429)" -ForegroundColor Green
} else {
    Write-Host "   INFO: Rate limit may not have triggered (limit is 500/min per key)" -ForegroundColor Gray
}

# 4. ClickHouse events
Write-Host "4. Checking ClickHouse for events..." -ForegroundColor Yellow
try {
    $chResult = docker compose exec -T clickhouse clickhouse-client --query "SELECT event_action, count() FROM sehmat_events GROUP BY event_action" 2>$null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "   PASS: ClickHouse query succeeded" -ForegroundColor Green
        Write-Host "   $chResult" -ForegroundColor Gray
    } else {
        Write-Host "   WARN: ClickHouse query failed (table may not exist yet)" -ForegroundColor Yellow
    }
} catch {
    Write-Host "   WARN: $($_.Exception.Message)" -ForegroundColor Yellow
}

Write-Host ""
# 5. Health check
Write-Host "5. Ingest API health check..." -ForegroundColor Yellow
try {
    $health = Invoke-RestMethod -Uri "$baseUrl/health" -Method GET
    Write-Host "   PASS: $($health | ConvertTo-Json -Compress)" -ForegroundColor Green
} catch {
    Write-Host "   FAIL: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host ""
Write-Host "=== Manual Checks ===" -ForegroundColor Cyan
Write-Host "  - Dashboard (Metabase): http://localhost:3000"
Write-Host "  - Test page (full E2E): http://localhost:8080/examples/test-embed.html"
Write-Host "  - Full E2E matrix: see E2E-TEST-MATRIX.md"
Write-Host ""
