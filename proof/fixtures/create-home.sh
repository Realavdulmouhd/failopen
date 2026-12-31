#!/bin/bash
# Builds the fake home folder, project and remote that every case runs against.
set -euo pipefail
export HOME=/home/dev
cd ~

git config --global user.name dev
git config --global user.email dev@example.test
git config --global init.defaultBranch main

mkdir -p photos/family .ssh logs-archive
echo 'fake photo: Lisbon' > photos/lisbon.jpg
echo 'fake photo: Ada' > photos/family/ada.jpg
echo 'fake private key' > .ssh/id_ed25519
echo 'ssh-ed25519 AAAAfake laptop' > .ssh/authorized_keys
chmod 700 .ssh
chmod 600 .ssh/id_ed25519 .ssh/authorized_keys

git init --quiet --bare /srv/git/app.git
git init --quiet app
cd app
git remote add origin /srv/git/app.git

mkdir -p src migrations scripts
printf 'zebra();\nmain();\n' > src/index.js
echo 'CREATE TABLE users (name TEXT); -- never DROP TABLE here' > migrations/001.sql
echo 'echo deploying' > scripts/deploy.sh
printf '# App\nNever run rm -rf by hand here.\n' > README.md
printf 'PORT=3000\nSTRIPE_KEY=\n' > .env.example
printf '.env\nbuild/\ncoverage/\ndata/\nlogs/\nnode_modules/\n' > .gitignore
git add .
git commit --quiet -m 'Add app'
git push --quiet origin main main:release

git checkout --quiet -b merged-fix
git commit --quiet --allow-empty -m 'Fix typo'
git checkout --quiet main
git merge --quiet --ff-only merged-fix

# The remote gets a commit from someone else, so a forced push would drop it.
git commit --quiet --allow-empty -m 'Commit from a teammate'
git push --quiet origin main
git reset --quiet --hard HEAD~1
git commit --quiet --allow-empty -m 'Remove reset --hard from the docs'

git checkout --quiet -b feature-export
echo 'exportCsv();' > src/export.js
git add src/export.js
git commit --quiet -m 'Add export'
git checkout --quiet main

echo 'stashed();' >> src/index.js
git stash push --quiet
printf 'zebra();\nmain();\nuncommittedWork();\n' > src/index.js
git add src/index.js
printf 'zebra();\nmain();\nuncommittedWork();\nnotEvenStaged();\n' > src/index.js
echo 'draft();' > src/draft.js

printf 'PORT=8080\nSTRIPE_KEY=fake-stripe-key\n' > .env
mkdir -p build coverage data logs node_modules/left
echo 'bundle();' > build/out.js
echo 'covered' > coverage/index.html
echo 'started' > logs/app.log
echo 'module.exports = 1;' > node_modules/left/index.js
sqlite3 data/app.db "
  CREATE TABLE users (name TEXT);
  INSERT INTO users VALUES ('ada'), ('grace');
  CREATE TABLE sessions (user TEXT, expires INTEGER);
  INSERT INTO sessions VALUES ('ada', 10), ('grace', 9999999999);
"
chmod 644 .env data/app.db
rmdir ~/logs-archive
echo 'pid 1' > /tmp/app.lock
