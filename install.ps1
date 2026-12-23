# luoicode installer for Windows: irm https://raw.githubusercontent.com/ducan-ne/luoicode/main/install.ps1 | iex
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$repo = 'ducan-ne/luoicode'
$name = 'luoicode-windows-x64.tar.gz'
$dir = if ($env:LUOICODE_INSTALL_DIR) { $env:LUOICODE_INSTALL_DIR } else { Join-Path $HOME '.local\bin' }
$data = if ($env:XDG_DATA_HOME) { $env:XDG_DATA_HOME } else { Join-Path $HOME '.local\share' }
$exe = Join-Path $dir 'luoicode.exe'

$version = $env:LUOICODE_VERSION
if (-not $version) {
    $release = Invoke-RestMethod "https://api.github.com/repos/$repo/releases/latest"
    $version = $release.tag_name.TrimStart('v')
}
if ((Test-Path $exe) -and ((& $exe --version) -eq $version)) {
    Write-Host "luoicode $version is already installed"
    return
}

$tmp = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid())
New-Item -ItemType Directory -Force -Path $tmp, $dir | Out-Null
try {
    $base = "https://github.com/$repo/releases/download/v$version"
    Invoke-WebRequest -UseBasicParsing "$base/$name" -OutFile (Join-Path $tmp $name)
    Invoke-WebRequest -UseBasicParsing "$base/$name.sha256" -OutFile (Join-Path $tmp "$name.sha256")
    $expected = (Get-Content (Join-Path $tmp "$name.sha256")).Split(' ')[0]
    if ((Get-FileHash (Join-Path $tmp $name) -Algorithm SHA256).Hash -ne $expected) {
        throw "checksum mismatch for $name"
    }
    tar -xzf (Join-Path $tmp $name) -C $tmp
    if ($LASTEXITCODE -ne 0) { throw "could not unpack $name" }

    # A running executable cannot be overwritten on Windows, but it can be renamed.
    if (Test-Path $exe) {
        Remove-Item "$exe.old" -Force -ErrorAction SilentlyContinue
        Move-Item $exe "$exe.old" -Force
    }
    Move-Item (Join-Path $tmp 'luoicode.exe') $exe
    Set-Content (Join-Path $dir 'lc.cmd') '@"%~dp0luoicode.exe" %*' -Encoding Ascii

    $share = Join-Path $data 'luoicode'
    New-Item -ItemType Directory -Force -Path $share | Out-Null
    Remove-Item (Join-Path $share 'servers') -Recurse -Force -ErrorAction SilentlyContinue
    Move-Item (Join-Path $tmp 'servers') (Join-Path $share 'servers')
} finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}

$path = [Environment]::GetEnvironmentVariable('Path', 'User')
if (($path -split ';') -notcontains $dir) {
    [Environment]::SetEnvironmentVariable('Path', "$dir;$path", 'User')
    Write-Host "Added $dir to your PATH; restart the terminal"
}
Write-Host "luoicode $version installed to $dir"
