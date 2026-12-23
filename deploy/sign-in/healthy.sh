#!/bin/bash
# Asks the sign-in service whether it is ready. The image has no curl, so this uses what bash can do itself.
exec 3<>/dev/tcp/127.0.0.1/9000
printf 'GET /health/ready HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n' >&3
head -1 <&3 | grep -q ' 200 '
