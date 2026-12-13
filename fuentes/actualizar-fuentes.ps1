# Prepara las fuentes de esta carpeta para el editor de carteles (Windows).
# Lo lanza «actualizar-fuentes.bat»; no hace falta abrirlo a mano.
$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$files = Get-ChildItem -LiteralPath $dir -File | Where-Object { $_.Extension -match '^\.(ttf|otf|woff2?)$' } | Sort-Object Name
$sb = New-Object System.Text.StringBuilder
[void]$sb.AppendLine('// Archivo generado por actualizar-fuentes. No lo edites a mano.')
[void]$sb.AppendLine('window.AVALON_FUENTES = {')
foreach ($f in $files) {
  $name = ([IO.Path]::GetFileNameWithoutExtension($f.Name) -replace '[-_]+', ' ' -replace '["''\\]', '').Trim()
  $ext = $f.Extension.TrimStart('.').ToLower()
  $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($f.FullName))
  [void]$sb.AppendLine('  "' + $name + '": "data:font/' + $ext + ';base64,' + $b64 + '",')
  Write-Host ("  + " + $name)
}
[void]$sb.AppendLine('};')
[IO.File]::WriteAllText((Join-Path $dir 'fuentes.js'), $sb.ToString(), (New-Object System.Text.UTF8Encoding $false))
Write-Host ""
Write-Host ("Listo: " + @($files).Count + " fuente(s) preparadas. Vuelve al editor y recarga la pagina (F5).")
