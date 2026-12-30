$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

# Ensure WinLibs tools are discoverable in PATH if installed via winget
$winlibsBins = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Filter "cmake.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
if ($winlibsBins) {
    $env:Path = "$($winlibsBins.DirectoryName);$env:Path"
}

$CliExe = Join-Path $Root "cpp_core\build\rsaas_cli.exe"
if (-not (Test-Path $CliExe)) {
    Write-Host "[1/3] Building C++17 safety core..." -ForegroundColor Cyan
    $specFile = Join-Path $Root "cpp_core\build_winlibs.specs"
    $cmakeArgs = @("-S", (Join-Path $Root "cpp_core"), "-B", (Join-Path $Root "cpp_core\build"), "-G", "Ninja", "-DCMAKE_BUILD_TYPE=Release")
    if (Test-Path $specFile) {
        $fso = New-Object -ComObject Scripting.FileSystemObject
        $specShort = $fso.GetFile($specFile).ShortPath
        $cmakeArgs += "-DCMAKE_EXE_LINKER_FLAGS=-specs=$specShort -static"
    }
    cmake @cmakeArgs
    cmake --build (Join-Path $Root "cpp_core\build")
    ctest --test-dir (Join-Path $Root "cpp_core\build") --output-on-failure
}

Write-Host "[2/3] Starting Node -> C++17 bridge on http://127.0.0.1:8787..." -ForegroundColor Cyan
$bridgeScript = Join-Path $Root "bridge\server.js"
$bridge = Start-Process -FilePath "node" -ArgumentList "`"$bridgeScript`"" -PassThru -NoNewWindow

try {
    Write-Host "[3/3] Starting React + Vite console on http://localhost:5173..." -ForegroundColor Cyan
    Set-Location (Join-Path $Root "frontend")
    npm run dev
} finally {
    if ($bridge -and -not $bridge.HasExited) {
        Stop-Process -Id $bridge.Id -Force -ErrorAction SilentlyContinue
    }
}
