#!/bin/bash
# 린트 · 타입 검사 · 테스트를 한 번에 (필요: node 20+, eslint, typescript 전역 설치)
set -e
cd "$(dirname "$0")"
cp ../src/Code.gs code.js
python3 -c "
import re; s=open('../src/Index.html', encoding='utf-8').read()
open('client.js','w', encoding='utf-8').write('\n'.join(re.findall(r'<script>(.*?)</script>', s, re.S)))"
echo '== lint';  eslint code.js client.js && echo 'lint OK'
echo '== types'; tsc -p tsconfig.server.json && tsc -p tsconfig.client.json && echo 'types OK'
echo '== tests'; node --test ../test/plan.test.js
