const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// 1) check src.zip locales
try {
  const out = execSync('powershell -NoProfile -Command "[System.IO.Compression.ZipFile]::OpenRead(\'medisecours-frontend/src.zip\').Entries | Where-Object { $_.FullName -match \'locales\' } | ForEach-Object { $_.FullName + \' | \' + $_.Length + \' | \' + $_.LastWriteTime }"', { encoding: 'utf8' });
  console.log(out);
} catch (e) {
  console.log('zip list failed:', e.message.slice(0, 200));
}
