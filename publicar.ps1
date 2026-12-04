# Publica a versao do package.json: build assinado + release no repositorio PUBLICO de instaladores
# (so instalador, assinatura e latest.json; o codigo nunca vai para la).
# Antes: suba a versao em package.json, app\package.json e src-tauri\Cargo.toml.
# Uso: .\publicar.ps1 -Notas 'O que mudou'
param([string]$Notas = 'Melhorias e correções.')
$ErrorActionPreference = 'Stop'
$repo = 'pkthegoat7/placacheco-releases'
$env:Path = "$env:Path;C:\Program Files\GitHub CLI"

$versao = (Get-Content (Join-Path $PSScriptRoot 'package.json') -Raw | ConvertFrom-Json).version
$tag = "v$versao"
$lista = gh release list --repo $repo --limit 100 --json tagName | ConvertFrom-Json
if ($LASTEXITCODE) { throw 'Nao consegui consultar o GitHub (confira com: gh auth status).' }
if (@($lista | ForEach-Object { $_.tagName }) -contains $tag) { throw "A versao $versao ja foi publicada. Suba o numero da versao." }

& (Join-Path $PSScriptRoot 'build.ps1')

# Nome sem espacos: ele vai no endereco de download.
$nome = "PlacaCheco-Setup-$versao.exe"
$pasta = Join-Path $PSScriptRoot "dist\publicar\$versao"
New-Item -ItemType Directory -Force $pasta | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'dist\Instalar PlacaCheco.exe') "$pasta\$nome" -Force
Copy-Item (Join-Path $PSScriptRoot 'dist\Instalar PlacaCheco.exe.sig') "$pasta\$nome.sig" -Force

$latest = [ordered]@{
  version = $versao
  notes = $Notas
  pub_date = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  platforms = @{ 'windows-x86_64' = @{
    signature = [IO.File]::ReadAllText("$pasta\$nome.sig").Trim()
    url = "https://github.com/$repo/releases/download/$tag/$nome"
  } }
}
# Sem BOM: o programa nao le o JSON com ele.
[IO.File]::WriteAllText("$pasta\latest.json", ($latest | ConvertTo-Json -Depth 5))

gh release create $tag "$pasta\$nome" "$pasta\$nome.sig" "$pasta\latest.json" --repo $repo --title "PlacaCheco $versao" --notes $Notas
if ($LASTEXITCODE) { throw 'A publicacao falhou.' }
Write-Host "Publicado: https://github.com/$repo/releases/tag/$tag"
