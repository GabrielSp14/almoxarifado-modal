@echo off
py -m pip install -r backend\requirements.txt
npm install
npm run dev
pause
