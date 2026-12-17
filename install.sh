#!/bin/sh
set -eu
cd "$(dirname "$0")"
python3 -m pip install --user -r requirements.txt
echo "Dependencies installed. Run ./executar.sh"
