@echo off
fly ssh console -a washqueue-api -C "node /app/scratch-smtp-verify.js"
