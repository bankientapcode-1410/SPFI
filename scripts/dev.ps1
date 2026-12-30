<#
.SYNOPSIS
    SmartPC Local Dev & Demo Orchestrator Script (DD-LOCAL-DEV-AUTOMATION)
.DESCRIPTION
    Automates environment diagnostics, Frontend UI demo, Backend execution,
    MySQL local database bootstrap, and Docker Compose orchestration.
.EXAMPLE
    .\scripts\dev.ps1
    .\scripts\dev.ps1 -Mode check
    .\scripts\dev.ps1 -Mode ui
    .\scripts\dev.ps1 -Mode full
    .\scripts\dev.ps1 -Mode setup-db
    .\scripts\dev.ps1 -Mode stop
#>

param(
    [Parameter(Position = 0)]
    [ValidateSet("menu", "check", "ui", "backend", "full", "docker", "infra", "setup-db", "seed", "seed-users", "stop", "help")]
    [string]$Mode = "menu",

    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# Resolve project root paths
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir
$FrontendDir = Join-Path $ProjectRoot "frontend"
$BackendDir = Join-Path $ProjectRoot "backend"
$BackendJar = Join-Path $BackendDir "target\smartpc-backend-1.0.0-SNAPSHOT.jar"
$InitSqlPath = Join-Path $ProjectRoot "docker\mysql\init.sql"

$FrontendPort = 3000
$BackendPort = 8080
$MySqlPort = 3306
$RedisPort = 6379
$ElasticsearchPort = 9200

function Import-DotEnv {
    $dotEnvPath = Join-Path $ProjectRoot ".env"
    if (-not (Test-Path $dotEnvPath)) { return }
    try {
        $lines = Get-Content -Path $dotEnvPath -ErrorAction SilentlyContinue
        foreach ($rawLine in $lines) {
            if ($null -eq $rawLine) { continue }
            $line = $rawLine.Trim()
            if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith("#")) { continue }
            $eqIdx = $line.IndexOf("=")
            if ($eqIdx -le 0) { continue }
            $key = $line.Substring(0, $eqIdx).Trim()
            $val = $line.Substring($eqIdx + 1).Trim()
            if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
                if ($val.Length -ge 2) {
                    $val = $val.Substring(1, $val.Length - 2)
                }
            }
            if (-not [string]::IsNullOrWhiteSpace($key)) {
                $existing = [System.Environment]::GetEnvironmentVariable($key, "Process")
                if ([string]::IsNullOrEmpty($existing)) {
                    [System.Environment]::SetEnvironmentVariable($key, $val, "Process")
                }
            }
        }
        if ($env:DB_PORT -and ($env:DB_PORT -match '^\d+$')) {
            $script:MySqlPort = [int]$env:DB_PORT
        }
    } catch {
        Write-Host "[WARN] Failed to parse .env file: $($_.Exception.Message)" -ForegroundColor Yellow
    }
}

Import-DotEnv

# ============================================================================
# Helper Output Functions
# ============================================================================
function Write-Banner {
    Write-Host ""
    Write-Host "======================================================================" -ForegroundColor Cyan
    Write-Host "   SMARTPC - LOCAL DEV & DEMO LAUNCHER (DD-LOCAL-DEV-AUTOMATION)      " -ForegroundColor Cyan
    Write-Host "======================================================================" -ForegroundColor Cyan
}

function Write-StatusLine {
    param(
        [string]$Name,
        [string]$Status,
        [string]$Detail,
        [string]$Color = "Green"
    )
    $paddedName = $Name.PadRight(22)
    $paddedStatus = ("[$Status]").PadRight(10)
    Write-Host "  $paddedName " -NoNewline
    Write-Host $paddedStatus -ForegroundColor $Color -NoNewline
    Write-Host " $Detail"
}

# ============================================================================
# Environment Detector Functions
# ============================================================================
function Test-TcpPort {
    param([int]$Port)
    try {
        $connections = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($null -ne $connections) {
            return $true
        }
    } catch {}

    foreach ($targetHost in @("127.0.0.1", "::1")) {
        try {
            $client = New-Object System.Net.Sockets.TcpClient
            $iar = $client.BeginConnect($targetHost, $Port, $null, $null)
            $connected = $iar.AsyncWaitHandle.WaitOne(150, $false) -and $client.Connected
            if ($connected) {
                $client.EndConnect($iar)
                $client.Close()
                return $true
            }
            $client.Close()
        } catch {}
    }
    return $false
}

function Try-StartMySqlService {
    if ($MySqlPort -ne 3306) {
        Write-Host "[WARN] (ENV-MYSQL-01) MySQL is not listening on configured port $MySqlPort. Ensure your MySQL server/container is running." -ForegroundColor Yellow
        return
    }
    Write-Host "[WARN] (ENV-MYSQL-01) MySQL is not listening on port $MySqlPort. Attempting to start MySQL80 service..." -ForegroundColor Yellow
    try {
        Start-Service -Name "MySQL80" -ErrorAction Stop
    } catch {
        Write-Host "[WARN] Could not auto-start Windows service MySQL80 ($($_.Exception.Message)). Ensure MySQL is running on port $MySqlPort." -ForegroundColor Yellow
    }
}

function Get-PortOwnerSummary {
    param([int]$Port)
    try {
        $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($conns) {
            $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
            $parts = @()
            foreach ($procId in $pids) {
                $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
                $procName = if ($proc) { $proc.ProcessName } else { "PID" }
                $parts += "$procName (PID: $procId)"
            }
            return ($parts -join ", ")
        }
    } catch {}
    return "unknown process"
}

function Resolve-JavaEnvironment {
    # 1. Check if java is already in PATH
    $javaCmd = Get-Command java -ErrorAction SilentlyContinue
    if ($null -ne $javaCmd) {
        return $javaCmd.Source
    }

    # 2. Scan standard Windows JDK installation folders
    $searchRoots = @(
        "C:\Program Files\Java",
        "C:\Program Files\Eclipse Adoptium",
        "C:\Program Files\Microsoft",
        "C:\Program Files\BellSoft",
        "C:\Program Files\Amazon Corretto",
        "C:\Program Files\Zulu",
        "$env:USERPROFILE\.jdks",
        "$env:LOCALAPPDATA\Programs\Eclipse Adoptium"
    )

    foreach ($root in $searchRoots) {
        if (Test-Path $root) {
            $candidates = Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
            foreach ($dir in $candidates) {
                $javaExe = Join-Path $dir.FullName "bin\java.exe"
                if (Test-Path $javaExe) {
                    $env:JAVA_HOME = $dir.FullName
                    $env:Path = "$(Join-Path $dir.FullName 'bin');$env:Path"
                    return $javaExe
                }
            }
        }
    }
    return $null
}

function Resolve-MySqlClient {
    $mysqlCmd = Get-Command mysql -ErrorAction SilentlyContinue
    if ($null -ne $mysqlCmd) {
        return $mysqlCmd.Source
    }
    $standardPath = "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe"
    if (Test-Path $standardPath) {
        return $standardPath
    }
    return $null
}

function Get-EnvironmentStatus {
    $javaExe = Resolve-JavaEnvironment
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    $npmCmd = Get-Command npm -ErrorAction SilentlyContinue
    $mvnCmd = Get-Command mvn -ErrorAction SilentlyContinue
    $dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
    $mysqlExe = Resolve-MySqlClient
    $mysqlSvc = $null
    try {
        $mysqlSvc = Get-Service -Name "MySQL*" -ErrorAction SilentlyContinue | Select-Object -First 1
    } catch {
        $mysqlSvc = $null
    }

    $nodeVersion = if ($nodeCmd) { (& node -v 2>$null) } else { $null }
    $npmVersion = if ($npmCmd) { (& npm -v 2>$null) } else { $null }

    $javaVersion = $null
    if ($javaExe) {
        try {
            $verOut = cmd /c "`"$javaExe`" -version 2>&1"
            $javaVersion = ($verOut | Select-Object -First 1)
        } catch {
            $javaVersion = "Detected"
        }
    }

    return [PSCustomObject]@{
        HasNode         = ($null -ne $nodeCmd)
        NodeVersion     = $nodeVersion
        HasNpm          = ($null -ne $npmCmd)
        NpmVersion      = $npmVersion
        HasNodeModules  = (Test-Path (Join-Path $FrontendDir "node_modules"))
        HasJava         = ($null -ne $javaExe)
        JavaExe         = $javaExe
        JavaVersion     = $javaVersion
        HasMaven        = ($null -ne $mvnCmd)
        HasBackendJar   = (Test-Path $BackendJar)
        HasDocker       = ($null -ne $dockerCmd)
        HasMySqlClient  = ($null -ne $mysqlExe)
        MySqlExe        = $mysqlExe
        MySqlService    = if ($mysqlSvc) { "$($mysqlSvc.Name) ($($mysqlSvc.Status))" } else { "Not Found" }
        MySqlRunning    = (Test-TcpPort -Port $MySqlPort)
        RedisRunning         = (Test-TcpPort -Port $RedisPort)
        ElasticsearchRunning = (Test-TcpPort -Port $ElasticsearchPort)
        FrontendRunning      = (Test-TcpPort -Port $FrontendPort)
        BackendRunning  = (Test-TcpPort -Port $BackendPort)
    }
}

function Show-EnvironmentReport {
    $status = Get-EnvironmentStatus
    Write-Banner
    Write-Host "  [1] TOOLCHAIN & DEPENDENCIES" -ForegroundColor Yellow

    if ($status.HasNode) {
        Write-StatusLine "Node.js & npm" "OK" "node $($status.NodeVersion) | npm v$($status.NpmVersion)" "Green"
    } else {
        Write-StatusLine "Node.js & npm" "MISSING" "Install via: winget install OpenJS.NodeJS.LTS" "Red"
    }

    if ($status.HasNodeModules) {
        Write-StatusLine "Frontend Packages" "READY" "frontend/node_modules installed" "Green"
    } else {
        Write-StatusLine "Frontend Packages" "PENDING" "Will auto-run 'npm install' on start" "Yellow"
    }

    if ($status.HasJava) {
        Write-StatusLine "Java Runtime (JDK)" "OK" "$($status.JavaVersion)" "Green"
    } else {
        Write-StatusLine "Java Runtime (JDK)" "MISSING" "Install via: winget install EclipseAdoptium.Temurin.21.JDK" "Yellow"
    }

    if ($status.HasMaven) {
        Write-StatusLine "Apache Maven" "OK" "mvn available in PATH" "Green"
    } elseif ($status.HasBackendJar) {
        Write-StatusLine "Backend Prebuilt JAR" "READY" "target/smartpc-backend-1.0.0-SNAPSHOT.jar found (Maven optional)" "Green"
    } else {
        Write-StatusLine "Apache Maven" "MISSING" "Install Maven or use Docker Compose" "Yellow"
    }

    if ($status.HasDocker) {
        Write-StatusLine "Docker Desktop" "OK" "docker CLI available" "Green"
    } else {
        Write-StatusLine "Docker Desktop" "OPTIONAL" "Not in PATH (Only needed for 'docker' or 'infra' modes)" "DarkGray"
    }

    Write-Host ""
    Write-Host "  [2] ACTIVE SERVICES & PORTS" -ForegroundColor Yellow

    if ($status.MySqlRunning) {
        Write-StatusLine "MySQL Server ($MySqlPort)" "RUNNING" "Service: $($status.MySqlService)" "Green"
    } else {
        Write-StatusLine "MySQL Server ($MySqlPort)" "STOPPED" "Service: $($status.MySqlService)" "Yellow"
    }

    if ($status.RedisRunning) {
        Write-StatusLine "Redis Cache (6379)" "RUNNING" "Listening on localhost:6379" "Green"
    } else {
        Write-StatusLine "Redis Cache (6379)" "OFFLINE" "Optional for UI demo" "DarkGray"
    }

    if ($status.ElasticsearchRunning) {
        Write-StatusLine "Elasticsearch (9200)" "RUNNING" "Listening on localhost:9200" "Green"
    } else {
        Write-StatusLine "Elasticsearch (9200)" "OFFLINE" "Optional (auto-falls back to MySQL)" "DarkGray"
    }

    if ($status.BackendRunning) {
        Write-StatusLine "Backend API (8080)" "RUNNING" "http://localhost:8080/swagger-ui.html" "Green"
    } else {
        Write-StatusLine "Backend API (8080)" "STOPPED" "Not running" "DarkGray"
    }

    if ($status.FrontendRunning) {
        Write-StatusLine "Frontend UI (3000)" "RUNNING" "http://localhost:3000" "Green"
    } else {
        Write-StatusLine "Frontend UI (3000)" "STOPPED" "Not running" "DarkGray"
    }

    Write-Host "======================================================================" -ForegroundColor Cyan
    return $status
}

# ============================================================================
# Action Runners
# ============================================================================
function Start-FrontendService {
    param([bool]$OpenBrowserWindow = $true)

    $status = Get-EnvironmentStatus
    if (-not $status.HasNode) {
        Write-Host "[ERROR] (ENV-NODE-01) Node.js is not installed. Run: winget install OpenJS.NodeJS.LTS" -ForegroundColor Red
        exit 10
    }

    if ($status.FrontendRunning) {
        $owner = Get-PortOwnerSummary -Port $FrontendPort
        Write-Host "[ERROR] (ENV-FE-PORT) Port $FrontendPort is already in use by $owner." -ForegroundColor Red
        Write-Host "        Run '.\dev.cmd stop' first (or stop the existing process/container) to start a clean Frontend dev server." -ForegroundColor Yellow
        exit 12
    }

    if (-not $status.HasNodeModules) {
        Write-Host "[INFO] (ENV-FE-DEPS) Installing frontend dependencies (npm install)..." -ForegroundColor Yellow
        Push-Location $FrontendDir
        try {
            & npm install
            if ($LASTEXITCODE -ne 0) { exit 11 }
        } finally {
            Pop-Location
        }
    }

    Write-Host ""
    Write-Host "----------------------------------------------------------------------" -ForegroundColor Green
    Write-Host "  Starting SmartPC Frontend (Vite + React 18) on http://localhost:3000" -ForegroundColor Green
    Write-Host "  Available Demo Routes:" -ForegroundColor White
    Write-Host "    - Storefront & Catalog (UC1a): http://localhost:3000/products" -ForegroundColor Cyan
    Write-Host "    - Admin Products & Specs (UC5): http://localhost:3000/admin/products" -ForegroundColor Cyan
    Write-Host "    - Admin Category Tree (UC5):    http://localhost:3000/admin/categories" -ForegroundColor Cyan
    Write-Host "  (Note: Built-in Mock Fallback is active automatically if Backend is off)" -ForegroundColor DarkGray
    Write-Host "----------------------------------------------------------------------" -ForegroundColor Green
    Write-Host ""

    if ($OpenBrowserWindow -and (-not $NoBrowser)) {
        Start-Job -ArgumentList $FrontendPort -ScriptBlock {
            param($port)
            $deadline = (Get-Date).AddSeconds(20)
            while ((Get-Date) -lt $deadline) {
                foreach ($targetHost in @("127.0.0.1", "::1")) {
                    try {
                        $client = New-Object System.Net.Sockets.TcpClient
                        $iar = $client.BeginConnect($targetHost, $port, $null, $null)
                        if ($iar.AsyncWaitHandle.WaitOne(250, $false) -and $client.Connected) {
                            $client.EndConnect($iar)
                            $client.Close()
                            Start-Process "http://localhost:$port"
                            return
                        }
                        $client.Close()
                    } catch {}
                }
                Start-Sleep -Milliseconds 300
            }
            Start-Process "http://localhost:$port"
        } | Out-Null
    }

    Push-Location $FrontendDir
    try {
        & npm run dev
    } finally {
        Pop-Location
    }
}

function Assert-JwtSecretConfigured {
    $secret = $env:JWT_SECRET
    $byteLen = if ([string]::IsNullOrWhiteSpace($secret)) { 0 } else { [System.Text.Encoding]::UTF8.GetByteCount($secret) }
    if ([string]::IsNullOrWhiteSpace($secret) -or $byteLen -lt 32) {
        Write-Host ""
        Write-Host "[ERROR] (ENV-JWT-01) JWT_SECRET is missing or shorter than 32 bytes (current: $byteLen bytes)." -ForegroundColor Red
        Write-Host "        Add a random JWT_SECRET to your local .env file before starting Backend or Docker Compose." -ForegroundColor Yellow
        Write-Host "        PowerShell: `$b=New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes(`$b); [BitConverter]::ToString(`$b).Replace('-','').ToLower()" -ForegroundColor Cyan
        Write-Host "        Bash/macOS: openssl rand -hex 32" -ForegroundColor Cyan
        exit 23
    }
}

function Start-BackendService {
    $status = Get-EnvironmentStatus
    if (-not $status.HasJava) {
        Write-Host ""
        Write-Host "[ERROR] (ENV-JAVA-01) Java JDK is not installed or not in PATH." -ForegroundColor Red
        Write-Host "To run the Spring Boot Backend locally, install JDK 21+ or JDK 25 via winget:" -ForegroundColor Yellow
        Write-Host "    winget install EclipseAdoptium.Temurin.21.JDK" -ForegroundColor Cyan
        Write-Host "Or install Docker Desktop and run: .\dev.cmd docker" -ForegroundColor Cyan
        Write-Host "(Tip: You can still demo the Frontend right now with: .\dev.cmd ui)" -ForegroundColor Green
        exit 20
    }

    Assert-JwtSecretConfigured
    if ([string]::IsNullOrWhiteSpace($env:SPRING_PROFILES_ACTIVE)) {
        $env:SPRING_PROFILES_ACTIVE = "dev"
    }

    if (-not $status.MySqlRunning) {
        Try-StartMySqlService
    }

    Write-Host "[INFO] Starting SmartPC Backend on http://localhost:8080 ..." -ForegroundColor Green
    Push-Location $BackendDir
    try {
        if ($status.HasMaven) {
            & mvn spring-boot:run
        } elseif ($status.HasBackendJar) {
            Write-Host "[INFO] Maven not in PATH; launching pre-packaged JAR: $BackendJar" -ForegroundColor Cyan
            & $status.JavaExe -jar $BackendJar
        } else {
            Write-Host "[ERROR] (ENV-BE-JAR) Neither Maven nor prebuilt JAR was found." -ForegroundColor Red
            exit 21
        }
    } finally {
        Pop-Location
    }
}

function Stop-BackendOnPort {
    try {
        $conns = Get-NetTCPConnection -LocalPort $BackendPort -State Listen -ErrorAction SilentlyContinue
        if ($conns) {
            $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
            foreach ($procId in $pids) {
                if ($procId -gt 4) {
                    try {
                        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
                    } catch {}
                }
            }
        }
    } catch {}
}

function Write-NewBackendLogLines {
    param(
        [string]$LogPath,
        [ref]$PrintedLines
    )
    if (Test-Path $LogPath) {
        $lines = @(Get-Content -Path $LogPath -ErrorAction SilentlyContinue)
        if ($lines.Count -lt $PrintedLines.Value) {
            $PrintedLines.Value = 0
        }
        if ($lines.Count -gt $PrintedLines.Value) {
            for ($i = $PrintedLines.Value; $i -lt $lines.Count; $i++) {
                Write-Host "  [BE] $($lines[$i])" -ForegroundColor DarkGray
            }
            $PrintedLines.Value = $lines.Count
        }
    }
}

function Start-FullStackLocal {
    $status = Get-EnvironmentStatus
    if (-not $status.HasJava) {
        Write-Host ""
        Write-Host "[WARN] Java JDK is not installed yet, so Backend (Port 8080) cannot start locally." -ForegroundColor Yellow
        Write-Host "       Install JDK with: winget install EclipseAdoptium.Temurin.21.JDK" -ForegroundColor Cyan
        Write-Host "       Falling back to Frontend UI Demo mode (with built-in Mock Data)..." -ForegroundColor Green
        Start-Sleep -Seconds 2
        Start-FrontendService -OpenBrowserWindow $true
        return
    }

    if ($status.FrontendRunning) {
        $owner = Get-PortOwnerSummary -Port $FrontendPort
        Write-Host "[ERROR] (ENV-FE-PORT) Port $FrontendPort is already in use by $owner." -ForegroundColor Red
        Write-Host "        Run '.\dev.cmd stop' first to free port $FrontendPort before running '.\dev.cmd full'." -ForegroundColor Yellow
        exit 12
    }

    $backendProc = $null
    $startedBackendHere = $false
    $logsDir = Join-Path $ProjectRoot "logs"
    $backendLogPath = Join-Path $logsDir "backend-dev.log"

    try {
        if (-not $status.BackendRunning) {
            Assert-JwtSecretConfigured
            if ([string]::IsNullOrWhiteSpace($env:SPRING_PROFILES_ACTIVE)) {
                $env:SPRING_PROFILES_ACTIVE = "dev"
            }

            if (-not $status.MySqlRunning) {
                Try-StartMySqlService
            }

            if ($status.HasMaven) {
                $backendCmdString = "mvn spring-boot:run"
            } elseif ($status.HasBackendJar) {
                $backendCmdString = "`"$($status.JavaExe)`" -jar `"$BackendJar`""
            } else {
                Write-Host "[ERROR] (ENV-BE-JAR) Neither Maven nor prebuilt JAR was found." -ForegroundColor Red
                exit 21
            }

            if (-not (Test-Path $logsDir)) {
                New-Item -ItemType Directory -Path $logsDir -Force | Out-Null
            }

            # Reset stale log file before launching Backend so startup logs stream cleanly
            Remove-Item -Path $backendLogPath -Force -ErrorAction SilentlyContinue

            Write-Host "[INFO] Starting SmartPC Backend in background on http://localhost:8080 (same terminal, log: logs\backend-dev.log)..." -ForegroundColor Cyan
            $backendProc = Start-Process -FilePath "cmd.exe" `
                -ArgumentList "/c", "($backendCmdString) > `"$backendLogPath`" 2>&1" `
                -WorkingDirectory $BackendDir `
                -WindowStyle Hidden `
                -PassThru
            $startedBackendHere = $true

            $printedLines = 0
            $maxWaitSeconds = 90
            $deadline = (Get-Date).AddSeconds($maxWaitSeconds)

            while ((Get-Date) -lt $deadline) {
                Write-NewBackendLogLines -LogPath $backendLogPath -PrintedLines ([ref]$printedLines)

                if (Test-TcpPort -Port $BackendPort) {
                    Write-NewBackendLogLines -LogPath $backendLogPath -PrintedLines ([ref]$printedLines)
                    Write-Host "[OK] Backend API (8080) is ready! Ongoing logs -> logs\backend-dev.log" -ForegroundColor Green
                    break
                }

                if ($backendProc.HasExited) {
                    Start-Sleep -Milliseconds 200
                    Write-NewBackendLogLines -LogPath $backendLogPath -PrintedLines ([ref]$printedLines)
                    Write-Host "[ERROR] Backend exited unexpectedly (ExitCode: $($backendProc.ExitCode)). Check logs\backend-dev.log" -ForegroundColor Red
                    exit 22
                }

                Start-Sleep -Milliseconds 500
            }

            if (-not (Test-TcpPort -Port $BackendPort)) {
                Write-Host "[WARN] Backend is still starting after ${maxWaitSeconds}s (check logs\backend-dev.log). Starting Frontend UI now..." -ForegroundColor Yellow
            }
        } else {
            Write-Host "[INFO] Backend is already running on port 8080." -ForegroundColor Green
        }

        Start-FrontendService -OpenBrowserWindow $true
    } finally {
        if ($startedBackendHere) {
            Write-Host ""
            Write-Host "[INFO] Stopping background Backend process (port $BackendPort)..." -ForegroundColor Yellow
            if ($null -ne $backendProc -and (-not $backendProc.HasExited)) {
                & taskkill.exe /PID $backendProc.Id /T /F 2>$null | Out-Null
            }
            Stop-BackendOnPort
        }
    }
}

function Start-DockerEnvironment {
    param([bool]$InfraOnly = $false)

    $status = Get-EnvironmentStatus
    if (-not $status.HasDocker) {
        Write-Host "[ERROR] (ENV-DOCKER-01) Docker Desktop is not installed or not in PATH." -ForegroundColor Red
        Write-Host "Install Docker Desktop: winget install Docker.DockerDesktop" -ForegroundColor Yellow
        Write-Host "Or run Frontend Demo without Docker: .\dev.cmd ui" -ForegroundColor Green
        exit 40
    }

    # Compose v2 interpolates ${JWT_SECRET:?...} across the full file even for infra-only services
    Assert-JwtSecretConfigured

    Push-Location $ProjectRoot
    try {
        if ($InfraOnly) {
            Write-Host "[INFO] Starting infrastructure containers (mysql, redis, mailhog)..." -ForegroundColor Cyan
            & docker compose up -d mysql redis mailhog
        } else {
            Write-Host "[INFO] Starting full SmartPC stack via Docker Compose..." -ForegroundColor Cyan
            & docker compose up -d
            Write-Host ""
            Write-Host "  - Frontend UI:  http://localhost:3000" -ForegroundColor Green
            Write-Host "  - Swagger API:  http://localhost:8080/swagger-ui.html" -ForegroundColor Green
            Write-Host "  - Mailhog UI:   http://localhost:8025" -ForegroundColor Green
        }
    } finally {
        Pop-Location
    }
}

function Initialize-LocalDatabase {
    $status = Get-EnvironmentStatus
    if (-not $status.HasMySqlClient) {
        Write-Host "[ERROR] (ENV-MYSQL-01) mysql.exe client was not found." -ForegroundColor Red
        exit 30
    }

    if (-not $status.MySqlRunning) {
        Try-StartMySqlService
    }

    Write-Host ""
    Write-Host "======================================================================" -ForegroundColor Cyan
    Write-Host "  Bootstrap Local MySQL Database (smartpc_db & smartpc_user)" -ForegroundColor Cyan
    Write-Host "======================================================================" -ForegroundColor Cyan
    Write-Host "Enter your local MySQL 'root' password to create smartpc_db and smartpc_user:" -ForegroundColor Yellow

    $sqlStatements = @"
CREATE DATABASE IF NOT EXISTS smartpc_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'smartpc_user'@'localhost' IDENTIFIED BY 'smartpc_password';
CREATE USER IF NOT EXISTS 'smartpc_user'@'%' IDENTIFIED BY 'smartpc_password';
GRANT ALL PRIVILEGES ON smartpc_db.* TO 'smartpc_user'@'localhost';
GRANT ALL PRIVILEGES ON smartpc_db.* TO 'smartpc_user'@'%';
FLUSH PRIVILEGES;
"@

    & $status.MySqlExe -u root -p -e $sqlStatements
    if ($LASTEXITCODE -eq 0) {
        Write-Host "[OK] Database 'smartpc_db' and user 'smartpc_user' are ready!" -ForegroundColor Green
        # Auto-seed rules & warehouse products
        Seed-WarehouseInventory
    } else {
        Write-Host "[ERROR] Failed to initialize MySQL database. Please verify your root password." -ForegroundColor Red
        exit 30
    }
}

function Seed-WarehouseInventory {
    $seedScript = Join-Path $ScriptDir "seed-inventory.ps1"
    if (Test-Path $seedScript) {
        Write-Host "[INFO] Seeding warehouse product inventory..." -ForegroundColor Cyan
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $seedScript -Target auto
    } else {
        Write-Host "[ERROR] Seeding script not found: $seedScript" -ForegroundColor Red
        exit 31
    }
}

function Seed-DemoUsers {
    $sqlFile = Join-Path $ScriptDir "seed-demo-users.sql"
    if (-not (Test-Path $sqlFile)) {
        Write-Host "[ERROR] Demo users file not found: $sqlFile" -ForegroundColor Red
        exit 31
    }

    $status = Get-EnvironmentStatus
    $container = $null
    if ($status.HasDocker) {
        try { $container = & docker ps --filter "name=smartpc-mysql" --format "{{.Names}}" 2>$null } catch {}
    }

    $prevMySqlPwd = $env:MYSQL_PWD
    try {
        if ($container) {
            Write-Host "[INFO] Seeding demo users into Docker container smartpc-mysql..." -ForegroundColor Cyan
            $exe = "docker"
            $mysqlArgs = 'exec -i smartpc-mysql sh -c "MYSQL_PWD=$MYSQL_PASSWORD exec mysql --table -u$MYSQL_USER $MYSQL_DATABASE"'
        } elseif ($status.HasMySqlClient) {
            $dbHost = if ($env:DB_HOST) { $env:DB_HOST } else { "127.0.0.1" }
            $dbPort = if ($env:DB_PORT) { $env:DB_PORT } else { $MySqlPort }
            $dbName = if ($env:DB_NAME) { $env:DB_NAME } else { "smartpc_db" }
            $dbUser = if ($env:DB_USER) { $env:DB_USER } else { "smartpc_user" }
            $env:MYSQL_PWD = if ($env:DB_PASSWORD) { $env:DB_PASSWORD } else { "smartpc_password" }
            Write-Host "[INFO] Seeding demo users into $dbName at ${dbHost}:$dbPort..." -ForegroundColor Cyan
            $exe = $status.MySqlExe
            $mysqlArgs = "--table -h $dbHost -P $dbPort -u $dbUser $dbName"
        } else {
            Write-Host "[ERROR] (ENV-MYSQL-01) mysql.exe client was not found." -ForegroundColor Red
            exit 30
        }

        # Redirect the file itself: a PowerShell pipe would re-encode the Vietnamese text
        $proc = Start-Process -FilePath $exe -ArgumentList $mysqlArgs -RedirectStandardInput $sqlFile -NoNewWindow -Wait -PassThru
    } finally {
        $env:MYSQL_PWD = $prevMySqlPwd
    }

    if ($proc.ExitCode -ne 0) {
        Write-Host "[ERROR] Could not seed demo users. Check DB_USER/DB_PASSWORD in .env, and start the backend once so Flyway creates the tables." -ForegroundColor Red
        exit 32
    }
    Write-Host "[OK] Demo users are ready. Login: admin / admin123 (other LOCAL accounts: User@123)" -ForegroundColor Green
    Write-Host "     Admin page: http://localhost:$FrontendPort/admin/users (backend must be running)" -ForegroundColor Cyan
}

function Stop-AllDevServices {
    Write-Banner
    Write-Host "[INFO] Stopping local development processes on ports $FrontendPort and $BackendPort..." -ForegroundColor Yellow

    foreach ($port in @($FrontendPort, $BackendPort)) {
        $conns = $null
        try {
            $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
        } catch {}
        if ($conns) {
            $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique
            foreach ($procId in $pids) {
                if ($procId -gt 4) {
                    try {
                        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
                        Write-Host "  -> Stopping process $($proc.ProcessName) (PID: $procId) on port $port" -ForegroundColor Cyan
                        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
                    } catch {}
                }
            }
        } else {
            Write-Host "  -> Port $port is already free." -ForegroundColor DarkGray
        }
    }

    $status = Get-EnvironmentStatus
    if ($status.HasDocker) {
        Push-Location $ProjectRoot
        try {
            Write-Host "[INFO] Stopping Docker Compose containers (if any)..." -ForegroundColor Yellow
            $prevErrPref = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            try {
                & docker compose down 2>$null | Out-Null
            } catch {} finally {
                $ErrorActionPreference = $prevErrPref
            }
        } finally {
            Pop-Location
        }
    }

    Write-Host "[OK] All SmartPC local dev services stopped." -ForegroundColor Green
}

function Show-Help {
    Write-Banner
    Write-Host "  USAGE:" -ForegroundColor Yellow
    Write-Host "    .\dev.cmd [mode] [-NoBrowser]"
    Write-Host "    .\scripts\dev.ps1 [-Mode <mode>] [-NoBrowser]"
    Write-Host ""
    Write-Host "  AVAILABLE MODES:" -ForegroundColor Yellow
    Write-Host "    menu       (Default) Show environment dashboard & interactive launcher menu"
    Write-Host "    ui         Start Frontend React/Vite dev server on http://localhost:3000"
    Write-Host "    backend    Start Spring Boot Backend on http://localhost:8080"
    Write-Host "    full       Start Backend + Frontend together (auto-fallback to UI if no JDK)"
    Write-Host "    setup-db   Create 'smartpc_db' & 'smartpc_user' and seed warehouse products"
    Write-Host "    seed       Seed warehouse hardware products & rules into database (Local/Docker)"
    Write-Host "    seed-users Create demo accounts for the admin user management page (admin / admin123)"
    Write-Host "    docker     Start full stack via 'docker compose up -d'"
    Write-Host "    infra      Start only MySQL, Redis, Mailhog containers via Docker"
    Write-Host "    check      Run pre-flight environment & port diagnostics"
    Write-Host "    stop       Stop running dev servers on ports 3000 / 8080 and Docker containers"
    Write-Host "    help       Show this help message"
    Write-Host ""
}

function Show-InteractiveMenu {
    $status = Show-EnvironmentReport
    Write-Host ""
    Write-Host "  SELECT AN ACTION TO RUN:" -ForegroundColor Yellow
    Write-Host "    [1] Start Frontend UI Demo immediately (http://localhost:3000)  [Recommended Now]" -ForegroundColor Green
    Write-Host "    [2] Start Full Local Dev (Backend :8080 + Frontend :3000)" -ForegroundColor Cyan
    Write-Host "    [3] Start Backend Only (Spring Boot :8080)" -ForegroundColor White
    Write-Host "    [4] Setup Local MySQL Database (Create smartpc_db & smartpc_user)" -ForegroundColor White
    Write-Host "    [5] Seed Warehouse Products & Rules (Populate Kho hàng)" -ForegroundColor Yellow
    Write-Host "    [6] Start Full Stack via Docker Compose (docker compose up -d)" -ForegroundColor White
    Write-Host "    [7] Stop All Running Services (Free ports 3000 & 8080)" -ForegroundColor White
    Write-Host "    [0] Exit" -ForegroundColor DarkGray
    Write-Host ""

    $choice = Read-Host "  Enter option [0-7] (Press Enter for [1])"
    if ([string]::IsNullOrWhiteSpace($choice)) {
        $choice = "1"
    }

    switch ($choice.Trim()) {
        "1" { Start-FrontendService -OpenBrowserWindow $true }
        "2" { Start-FullStackLocal }
        "3" { Start-BackendService }
        "4" { Initialize-LocalDatabase }
        "5" { Seed-WarehouseInventory }
        "6" { Start-DockerEnvironment -InfraOnly $false }
        "7" { Stop-AllDevServices }
        "0" { Write-Host "Exiting." -ForegroundColor DarkGray; exit 0 }
        default {
            Write-Host "[WARN] Invalid option '$choice'." -ForegroundColor Yellow
            exit 1
        }
    }
}

# ============================================================================
# Main Mode Dispatcher
# ============================================================================
switch ($Mode) {
    "menu"     { Show-InteractiveMenu }
    "check"    { Show-EnvironmentReport | Out-Null }
    "ui"       { Start-FrontendService -OpenBrowserWindow $true }
    "backend"  { Start-BackendService }
    "full"     { Start-FullStackLocal }
    "docker"   { Start-DockerEnvironment -InfraOnly $false }
    "infra"    { Start-DockerEnvironment -InfraOnly $true }
    "setup-db" { Initialize-LocalDatabase }
    "seed"     { Seed-WarehouseInventory }
    "seed-users" { Seed-DemoUsers }
    "stop"     { Stop-AllDevServices }
    "help"     { Show-Help }
}
