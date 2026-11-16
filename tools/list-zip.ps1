Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [System.IO.Compression.ZipFile]::OpenRead('src.zip')
$z.Entries | Where-Object { $_.FullName -match 'locales' } | ForEach-Object { Write-Output ($_.FullName + ' | ' + $_.Length + ' | ' + $_.LastWriteTime) }
$z.Dispose()
