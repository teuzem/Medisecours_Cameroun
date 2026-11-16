import sys, zipfile
z = zipfile.ZipFile(sys.argv[1])
names = z.namelist()
fr = [n for n in names if 'personnel' in n]
print('personnel entries:', fr)
target = [n for n in names if n.replace('\\', '/').endswith('fr/personnel.json')]
for n in target:
    data = z.read(n).decode('utf-8', errors='replace')
    import re
    for m in re.finditer(r'"chargement":\s*"[^"]*"', data):
        if 'espace' in m.group(0):
            print(n, '=>', m.group(0))
