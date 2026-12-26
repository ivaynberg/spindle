"""Disposable macOS probes for the Spindle architecture. No provider turns or external remotes."""
from pathlib import Path
import os
import shutil
import socket
import subprocess
import tempfile

def run(*args, cwd=None, check=True):
    return subprocess.run(args, cwd=cwd or root, env=env, text=True,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=check)

def git(folder, *args):
    return run("git", *args, cwd=folder).stdout.strip()

def commit(folder, name):
    (folder / name).write_text(name)
    git(folder, "add", name)
    git(folder, "commit", "-qm", name)
    return git(folder, "rev-parse", "HEAD")

def probe_git():
    seed, store = root / 'seed', root / 'store.git'
    git(root, 'init', '-q', '-b', 'main', seed)
    start = commit(seed, 'base')
    git(root, 'clone', '--bare', seed, store)
    git(store, 'branch', 'feature', start)
    git(store, 'config', 'receive.denyNonFastForwards', 'true')
    git(seed, 'switch', '-qc', 'other-task')
    other = commit(seed, 'other-task-marker')
    git(seed, 'push', store, 'HEAD:refs/spindle/other/head')
    a,b = (root / n / 'repo' for n in ('thread-a','thread-b'))
    for folder in (a,b):
        git(root, 'clone', '--local', '-b', 'feature', store, folder)
    blob = git(a,'rev-parse','HEAD:base')
    path = Path('objects') / blob[:2] / blob[2:]
    print('Shared object inode:', (store / path).samefile(a / '.git' / path))
    print('Other task object present:', run('git','cat-file','-e',other,cwd=a,check=False).returncode==0)
    first=commit(a,'api')
    commit(b,'ui')
    git(a,'push','origin','feature')
    stale=run('git','push','origin','feature',cwd=b,check=False)
    assert stale.returncode and 'rejected' in stale.stdout
    git(b,'fetch','origin')
    git(b,'rebase','origin/feature')
    git(b,'push','origin','feature')
    assert git(store,'show','feature:api')=='api' and git(store,'show','feature:ui')=='ui'
    print('Stale push rejected, rebase and retry preserved both edits')
    git(store,'update-ref','refs/spindle/retain/a',first)
    git(store,'branch','-D','feature')
    git(store,'gc','--prune=now')
    git(root,'clone','--local',store,'restored')
    git(root/'restored','checkout','--detach',first)
    assert (root/'restored'/'api').exists() and not (root/'restored'/'ui').exists()
    print('Pinned SHA restored after deletion and GC')
    return a.parent

def probe_sandbox(work):
    if not shutil.which('codex'):
        print('Codex unavailable, sandbox probe skipped')
        return
    home=root/'codex'
    home.mkdir()
    (root/'profile').mkdir()
    (home/'config.toml').write_text('''[permissions.probe.filesystem]
":minimal" = "read"
[permissions.probe.filesystem.":workspace_roots"]
"." = "write"
''')
    with (home/'config.toml').open('a') as config:
        config.write(f"""
[permissions.ipc]
extends = "probe"
[permissions.ipc.network.unix_sockets]
"{work}/s.sock" = "allow"
""")
    (root/'outside').write_text('test fixture')
    print(run('codex','--version').stdout.strip())
    run('codex','app-server','generate-json-schema','--out',root/'schema')
    schema = ' '.join(f.read_text() for f in (root/'schema').rglob('*.json'))
    print('Methods in installed protocol:', [m for m in ('thread/resume','thread/fork','turn/steer','thread/compact/start','skills/list') if m in schema])
    with socket.socket(socket.AF_UNIX) as listener:
        listener.bind(str(work/'s.sock'))
        listener.listen(10)
        (work/'connect.c').write_text(r"""
#include <sys/socket.h>
#include <sys/un.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
int main(void){
 struct sockaddr_un addr = {0};
 addr.sun_family=AF_UNIX;
 if(!getcwd(addr.sun_path,sizeof(addr.sun_path)-8))return 2;
 strcat(addr.sun_path,"/s.sock");
 int s=socket(AF_UNIX,SOCK_STREAM,0);
 if(s<0 || connect(s,(struct sockaddr*)&addr,sizeof(addr))<0){perror("socket");return 1;}
 return 0;
}""")
        run('/usr/bin/cc','connect.c','-o','connect',cwd=work)
        baseline=run('./connect',cwd=work,check=False)
        print('socket control',baseline.returncode,baseline.stdout.strip())
        assert baseline.returncode==0
        for label,opts in [('workspace',['-P',':workspace']),('restricted',['-P','probe']),
                           ('profile socket rule',['-P','ipc']),
                           ('restricted + socket',['-P','probe','--allow-unix-socket',str(work/'s.sock')])]:
            test=run('codex','sandbox',*opts,'--','/bin/sh','-c','''
check() { if "$@" >/dev/null 2>&1; then echo yes; else echo no; fi; }
echo "outside write=$(check /usr/bin/touch ../outside-write)"
echo "outside read=$(check /bin/cat ../outside)"
echo "sibling read=$(check /bin/cat ../thread-b/repo/ui)"
echo "local write=$(check /usr/bin/touch local)"
echo "git metadata write=$(check /usr/bin/touch repo/.git/probe)"
./connect && echo socket=yes || echo socket=no
''',cwd=work,check=False)
            print(label, test.returncode, test.stdout.strip())

if __name__=='__main__':
    # A short, non-temporary workspace avoids blanket OS temp directory permissions.
    with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
        root=Path(directory).resolve()
        env=dict(PATH=os.environ['PATH'],HOME=str(root/'profile'),CODEX_HOME=str(root/'codex'),
                 GIT_CONFIG_NOSYSTEM='1',GIT_CONFIG_GLOBAL='/dev/null',GIT_TERMINAL_PROMPT='0',
                 GIT_AUTHOR_NAME='Probe',GIT_AUTHOR_EMAIL='probe@example.invalid',
                 GIT_COMMITTER_NAME='Probe',GIT_COMMITTER_EMAIL='probe@example.invalid',LC_ALL='C')
        work=probe_git()
        (work/('a'*36)/('b'*36)).mkdir(parents=True)
        with socket.socket(socket.AF_UNIX) as test:
            try:
                test.bind(str(work/('a'*36+'/'+'b'*36+'/s.sock')))
            except OSError as exc:
                print('Long path test:', exc)
        probe_sandbox(work)
