# Gera dist\Instalar PlacaCheco.exe (e o .sig da autoatualizacao; a chave fica em F:\dev\chaves, fora do repositorio). Tudo (alvo do Rust, temporarios e caches) fica no F:.
$ErrorActionPreference = 'Stop'
$raiz = $PSScriptRoot
if (-not $env:CARGO_HOME)  { $env:CARGO_HOME = 'F:\dev\rust\cargo' }
if (-not $env:RUSTUP_HOME) { $env:RUSTUP_HOME = 'F:\dev\rust\rustup' }
# O Tauri no Windows usa o compilador da Microsoft (VS 2022 Build Tools).
$env:RUSTUP_TOOLCHAIN = 'stable-x86_64-pc-windows-msvc'
$env:CARGO_TARGET_DIR = 'F:\dev\tmp\crm-kanban-target'
$env:TEMP = 'F:\dev\tmp\temp'; $env:TMP = $env:TEMP
$env:npm_config_cache = 'F:\dev\tmp\npm-cache'
$env:Path = "$env:CARGO_HOME\bin;$env:Path"
New-Item -ItemType Directory -Force $env:TEMP | Out-Null

function Invoke-Passo($nome, [scriptblock]$comando) {
  Write-Host "== $nome"
  # Programas nativos escrevem avisos na saida de erro; o que vale e o codigo de saida.
  $ErrorActionPreference = 'Continue'
  & $comando
  if ($LASTEXITCODE) { throw "Falhou: $nome (codigo $LASTEXITCODE)" }
}

$node = Join-Path $raiz 'app\node.exe'
if (-not (Test-Path $node)) { throw 'Falta app\node.exe (Node 24, Windows x64).' }

$chaves = 'F:\dev\chaves\placacheco'
if (-not (Test-Path "$chaves\atualizacao.key") -or -not (Test-Path "$chaves\senha.txt")) { throw "Falta a chave de assinatura em $chaves." }
# Estas duas so existem nas copias de teste da autoatualizacao: nunca no instalador de verdade.
Remove-Item Env:CRM_BUILD_TESTE_DADOS, Env:CRM_BUILD_TESTE_PORTA, Env:CRM_BUILD_TESTE_ANTIGOS -ErrorAction SilentlyContinue

# A versao e a do package.json (o tauri.conf.json le de la); os outros arquivos precisam acompanhar.
$versao = (Get-Content (Join-Path $raiz 'package.json') -Raw | ConvertFrom-Json).version
if ((Get-Content (Join-Path $raiz 'app\package.json') -Raw | ConvertFrom-Json).version -ne $versao -or
    -not (Select-String -Path (Join-Path $raiz 'src-tauri\Cargo.toml') -Pattern "^version = `"$versao`"" -Quiet)) {
  throw "Versoes diferentes: package.json esta em $versao; acerte app\package.json e src-tauri\Cargo.toml."
}

Push-Location $raiz
try {
  if (-not (Test-Path 'node_modules\@tauri-apps\cli')) { Invoke-Passo 'ferramenta do Tauri' { npm ci --no-audit --no-fund } }

  Invoke-Passo 'testes' { & $node --disable-warning=ExperimentalWarning --test testes\testar.mjs testes\whatsapp.mjs }

  # O que vai dentro do instalador: so o programa. Nunca dados, sessao ou configuracao.
  Write-Host '== recursos'
  $rec = Join-Path $raiz 'src-tauri\recursos'
  if (Test-Path $rec) { Remove-Item $rec -Recurse -Force }
  New-Item -ItemType Directory -Force "$rec\app" | Out-Null
  Copy-Item $node "$rec\node.exe"
  Copy-Item 'app\*.mjs', 'app\package.json', 'app\package-lock.json' "$rec\app"
  Copy-Item 'app\public' "$rec\app\public" -Recurse
  Push-Location "$rec\app"
  try { Invoke-Passo 'bibliotecas do servidor' { npm ci --omit=dev --no-audit --no-fund --prefer-offline } } finally { Pop-Location }

  # Sobras de um build anterior nao podem ir para o instalador novo.
  $bundle = Join-Path $env:CARGO_TARGET_DIR 'release\bundle\nsis'
  if (Test-Path $bundle) { Remove-Item "$bundle\*.exe", "$bundle\*.sig" -Force }
  foreach ($velho in 'app', 'node.exe') {
    $p = Join-Path $env:CARGO_TARGET_DIR "release\$velho"
    if (Test-Path $p) { Remove-Item $p -Recurse -Force }
  }

  # A chave so entra no ambiente na hora de assinar (as bibliotecas baixadas acima nao a enxergam).
  $env:TAURI_SIGNING_PRIVATE_KEY = [IO.File]::ReadAllText("$chaves\atualizacao.key")
  $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [IO.File]::ReadAllText("$chaves\senha.txt").Trim()
  try { Invoke-Passo 'aplicativo e instalador' { npx tauri build } }
  finally { Remove-Item Env:TAURI_SIGNING_PRIVATE_KEY, Env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD }

  $saida = Get-ChildItem "$bundle\*.exe" | Select-Object -First 1
  if (-not $saida) { throw 'O instalador nao foi gerado.' }
  New-Item -ItemType Directory -Force dist | Out-Null
  Copy-Item $saida.FullName 'dist\Instalar PlacaCheco.exe' -Force
  Copy-Item "$($saida.FullName).sig" 'dist\Instalar PlacaCheco.exe.sig' -Force
  Write-Host "Pronto: $raiz\dist\Instalar PlacaCheco.exe"
} finally { Pop-Location }
