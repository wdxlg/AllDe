# AllDe Cloud Server — Windows Server One-Click Service Installer (2016 / 2019 / 2022 / 2025, EN & CN)
param(
    [int]$Port = $(if ($env:ALLDE_CLOUD_PORT) { [int]$env:ALLDE_CLOUD_PORT } else { 8760 }),
    [string]$BindHost = $(if ($env:ALLDE_CLOUD_HOST) { $env:ALLDE_CLOUD_HOST } else { '0.0.0.0' }),
    [string]$DataHome = $(if ($env:ALLDE_CLOUD_HOME) { $env:ALLDE_CLOUD_HOME } else { Join-Path $PSScriptRoot 'data' }),
    [switch]$OpenFirewall = $true
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Find-Or-InstallNode {
    $candidates = @(
        (Join-Path $PSScriptRoot 'node-runtime\node.exe'),
        (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
        'C:\Program Files\nodejs\node.exe'
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }

    foreach ($bin in $candidates) {
        try {
            $ver = (& $bin -v 2>$null).Trim()
            if ($ver -match '^v(\d+)\.' -and [int]$Matches[1] -ge 20) {
                return $bin
            }
        } catch {}
    }

    $arch = if ($env:PROCESSOR_ARCHITECTURE -match 'ARM64') { 'arm64' } else { 'x64' }
    $nodeRoot = Join-Path $PSScriptRoot 'node-runtime'
    $zipFile = Join-Path $env:TEMP "allde-node-v22.14.0-win-$arch.zip"
    $extractTmp = Join-Path $env:TEMP "allde-node-extract-$PID"
    $urls = @(
        "https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-$arch.zip",
        "https://npmmirror.com/mirrors/node/v22.14.0/node-v22.14.0-win-$arch.zip"
    )

    Write-Host "[AllDe] 正在自动下载免安装 Node.js 22 LTS ($arch)..."
    $downloaded = $false
    foreach ($u in $urls) {
        try {
            if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
                & curl.exe -fSL --connect-timeout 15 --max-time 180 -o $zipFile $u
                if ($LASTEXITCODE -eq 0 -and (Test-Path $zipFile) -and (Get-Item $zipFile).Length -gt 5MB) {
                    $downloaded = $true; break
                }
            }
            Invoke-WebRequest -Uri $u -OutFile $zipFile -UseBasicParsing -TimeoutSec 180
            if ((Test-Path $zipFile) -and (Get-Item $zipFile).Length -gt 5MB) {
                $downloaded = $true; break
            }
        } catch {}
    }
    if (-not $downloaded) { throw '无法下载 Node.js 22 LTS，请检查服务器网络' }

    Remove-Item -LiteralPath $extractTmp -Recurse -Force -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force -Path $extractTmp | Out-Null
    try {
        if (Get-Command tar.exe -ErrorAction SilentlyContinue) {
            & tar.exe -xf $zipFile -C $extractTmp
        } else {
            Expand-Archive -LiteralPath $zipFile -DestinationPath $extractTmp -Force
        }
        $sub = Get-ChildItem -LiteralPath $extractTmp -Directory | Select-Object -First 1
        if (-not $sub) { throw 'Node.js 解压目录异常' }
        Remove-Item -LiteralPath $nodeRoot -Recurse -Force -ErrorAction SilentlyContinue
        Move-Item -LiteralPath $sub.FullName -Destination $nodeRoot -Force
    } finally {
        Remove-Item -LiteralPath $zipFile -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $extractTmp -Recurse -Force -ErrorAction SilentlyContinue
    }
    return (Join-Path $nodeRoot 'node.exe')
}

$nodeExe = Find-Or-InstallNode
$serverCjs = Join-Path $PSScriptRoot 'server.cjs'
$projectsDir = Join-Path $DataHome 'projects'
New-Item -ItemType Directory -Force -Path $DataHome, $projectsDir | Out-Null

& $nodeExe $serverCjs --home $DataHome --stop 2>$null | Out-Null

$runnerCmd = Join-Path $PSScriptRoot 'run-daemon.cmd'
$cmdLines = @(
    '@echo off',
    'chcp 65001 >nul',
    'setlocal',
    "set `"ALLDE_CLOUD_HOME=$DataHome`"",
    "set `"ALLDE_CLOUD_PROJECTS=$projectsDir`"",
    "set `"ALLDE_CLOUD_HOST=$BindHost`"",
    "set `"ALLDE_CLOUD_PORT=$Port`"",
    "`"$nodeExe`" `"$serverCjs`" >> `"$DataHome\stdout.log`" 2>&1"
)
[IO.File]::WriteAllLines($runnerCmd, $cmdLines, [Text.UTF8Encoding]::new($false))

$taskName = 'AllDeCloudServer'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if ($isAdmin) {
    & schtasks.exe /End /TN $taskName 2>$null | Out-Null
    & schtasks.exe /Delete /TN $taskName /F 2>$null | Out-Null
    $s4uOk = $false
    try {
        if (Get-Command Register-ScheduledTask -ErrorAction SilentlyContinue) {
            $act = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$runnerCmd`"" -WorkingDirectory $PSScriptRoot
            $trig = New-ScheduledTaskTrigger -AtStartup
            $acct = if ($env:USERDOMAIN) { "$env:USERDOMAIN\$env:USERNAME" } else { $env:USERNAME }
            $princ = New-ScheduledTaskPrincipal -UserId $acct -LogonType S4U -RunLevel Highest
            $set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
            Register-ScheduledTask -TaskName $taskName -Action $act -Trigger $trig -Principal $princ -Settings $set -Force | Out-Null
            Start-ScheduledTask -TaskName $taskName | Out-Null
            $s4uOk = $true
        }
    } catch { $s4uOk = $false }
    if (-not $s4uOk) {
        & schtasks.exe /Create /TN $taskName /SC ONSTART /RU SYSTEM /RL HIGHEST /TR "`"$runnerCmd`"" /F | Out-Null
        & schtasks.exe /Run /TN $taskName | Out-Null
    }
    if ($OpenFirewall -and $BindHost -eq '0.0.0.0') {
        Remove-NetFirewallRule -DisplayName 'AllDe Cloud Server' -ErrorAction SilentlyContinue
        New-NetFirewallRule -DisplayName 'AllDe Cloud Server' -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow | Out-Null
    }
} else {
    Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = "cmd.exe /c `"$runnerCmd`"" } | Out-Null
}

for ($i = 0; $i -lt 20; $i++) {
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/healthz" -UseBasicParsing -TimeoutSec 2
        if ($r.StatusCode -eq 200) { break }
    } catch {}
    Start-Sleep -Seconds 1
}

$env:ALLDE_CLOUD_HOME = $DataHome
$token = (& $nodeExe $serverCjs --home $DataHome --print-token).Trim()
Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host " AllDe Cloud Server 已启动并设为开机自启" -ForegroundColor Green
Write-Host " 监听端口: $BindHost`:$Port"
Write-Host " 连接令牌: $token"
Write-Host "============================================================" -ForegroundColor Green
