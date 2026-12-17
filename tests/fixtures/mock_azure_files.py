#!/usr/bin/env python3
import shutil
import sys
from pathlib import Path

args = sys.argv


def option(key: str) -> str:
    return args[args.index(key) + 1]


assert args[1:3] == ['storage', 'file'] and option('--account-name') == 'testaccount'
root = Path(__file__).parent
share = root / 'share'
share.mkdir(exist_ok=True)
op = args[3]
if op == 'exists':
    assert option('--share-name') == 'models'
    print('true' if (share / option('--path')).exists() else 'false')
    sys.exit()
with (share / 'calls').open('a') as calls:
    print(op, file=calls)
if op == 'upload-batch':
    assert option('--destination') == 'models'
    directory = share / option('--destination-path')
    shutil.copytree(option('--source'), directory, dirs_exist_ok=True)
    if (root / 'corrupt').exists():
        (directory / 'weights/model.bin').write_text('model parameterr')
elif op == 'download-batch':
    assert option('--source') == 'models'
    for file in share.glob(option('--pattern')):
        target = Path(option('--destination')) / file.relative_to(share)
        if file.is_dir():
            shutil.copytree(file, target)
        else:
            shutil.copyfile(file, target)
elif op == 'upload':
    assert option('--share-name') == 'models'
    shutil.copyfile(option('--source'), share / option('--path'))
else:
    sys.exit(2)
