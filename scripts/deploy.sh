#!/usr/bin/env bash
# Manual deploy: build the app and publish dist/ to the gh-pages branch.
# Usage: npm run deploy
set -euo pipefail
cd "$(dirname "$0")/.."

npm run build

WT=/tmp/mybudget-gh-deploy
git worktree remove --force "$WT" 2>/dev/null || true
git worktree add "$WT" gh-pages 2>/dev/null || {
  git branch -f gh-pages origin/gh-pages 2>/dev/null || true
  git worktree add "$WT" gh-pages
}

cd "$WT"
git rm -rf . --quiet
cp -r "$OLDPWD/dist/"* .
touch .nojekyll
printf 'node_modules/\ndist/\n*.tsbuildinfo\n.vite/\n' > .gitignore
git add -A
if git diff --cached --quiet; then
  echo "No changes to deploy."
else
  git -c user.name="$(git -C "$OLDPWD" config user.name || echo Devin)" \
      -c user.email="$(git -C "$OLDPWD" config user.email || echo dev@local)" \
      commit -m "Deploy $(date +%Y-%m-%d)" --quiet
  git push -f origin gh-pages
  echo "Deployed to gh-pages."
fi
cd "$OLDPWD"
git worktree remove --force "$WT"
