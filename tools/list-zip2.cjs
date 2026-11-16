const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// Minimal zip reader via PowerShell is overkill; list entries with python if available
const zipPath = process.argv[2];
const needle = process.argv[3];
try {
  const out = execFileSync('python', ['-c', `
import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
for n in z.namelist():
    if 'personnel' in n and n.endswith('.json'):
        print(n)
`, zipPath], { encoding: 'utf8' });
  console.log(out);
} catch (e) {
  console.log('python failed:', e.message);
}
