#!/bin/sh
# Makes deploy/: only the files the website needs, ready to drag into
# Cloudflare Pages (Upload and deploy). Run from anywhere: sh tools/make-deploy.sh
cd "$(dirname "$0")/.." || exit 1
rm -rf deploy && mkdir deploy
cp -R index.html *.css LICENSE src assets deploy/
find deploy -name ".DS_Store" -delete
echo "deploy/: $(find deploy -type f | wc -l | tr -d ' ') files, $(du -sh deploy | cut -f1)"
