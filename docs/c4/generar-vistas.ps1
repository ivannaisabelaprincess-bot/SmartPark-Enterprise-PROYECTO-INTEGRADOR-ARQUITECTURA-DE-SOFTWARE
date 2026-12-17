$ErrorActionPreference = 'Stop'
Get-Command dot -ErrorAction Stop | Out-Null

foreach ($archivo in Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.dot') {
  foreach ($formato in @('svg', 'png')) {
    $salida = Join-Path $PSScriptRoot ($archivo.BaseName + '.' + $formato)
    & dot "-T$formato" $archivo.FullName -o $salida
    if ($LASTEXITCODE -ne 0) { throw "Graphviz falló en $($archivo.Name)." }
    Write-Output $salida
  }
}
