#!/bin/sh
# The virus scanner, and beside it the program that brings new signatures. The first ones come with the image, so AERIS
# also starts without the internet. When they are older than a week, AERIS says so (docs/operations.md, virus-scanner).
set -eu
freshclam --config-file=/aeris/freshclam.conf --daemon --foreground --stdout &
exec clamd --config-file=/aeris/clamd.conf
