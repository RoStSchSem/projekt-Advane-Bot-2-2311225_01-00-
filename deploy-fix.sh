#!/bin/bash
echo "🚀 Deploying Fix to Railway..."

# Dateien committen
git add .
git commit -m "FIX: Bitget client export error and console.log issues"

# Zu Railway deployen
git push origin main

echo "✅ Fix deployed! Check logs in Railway dashboard"