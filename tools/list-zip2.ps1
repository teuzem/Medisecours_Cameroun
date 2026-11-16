Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [System.IO.Compression.ZipFile]::OpenRead('src.zip')
Write-Output ("entries: " + $z.Entries.Count)
foreach ($e in $z.Entries) {
  if ($e.FullName -match 'locales') {
    Write-Output ($e.FullName + ' | ' + $e.Length + ' | ' + $e.LastWriteTime)
  }
}
$z.Dispose()
