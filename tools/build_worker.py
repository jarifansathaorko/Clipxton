import os
import sys
import shutil
import subprocess

def main():
    root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    spec_file = os.path.join(root_dir, "tools", "worker.spec")
    build_dir = os.path.join(root_dir, "build")
    dist_dir = os.path.join(build_dir, "worker_server")
    target_dir = os.path.join(build_dir, "worker")

    print("==================================================")
    print("Building Clipxton Python Worker with PyInstaller...")
    print(f"Spec file: {spec_file}")
    print(f"Target dir: {target_dir}")
    print("==================================================")

    # Clean existing build target if present
    if os.path.exists(target_dir):
        print(f"Cleaning existing target directory: {target_dir}")
        shutil.rmtree(target_dir, ignore_errors=True)

    # Run PyInstaller
    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--distpath",
        build_dir,
        "--workpath",
        os.path.join(build_dir, "work"),
        spec_file
    ]

    print(f"Running command: {' '.join(cmd)}")
    result = subprocess.run(cmd, cwd=root_dir)
    if result.returncode != 0:
        print(f"ERROR: PyInstaller build failed with exit code {result.returncode}", file=sys.stderr)
        sys.exit(result.returncode)

    # If PyInstaller created build/worker_server, rename or copy to build/worker
    if os.path.exists(dist_dir) and dist_dir != target_dir:
        if os.path.exists(target_dir):
            shutil.rmtree(target_dir, ignore_errors=True)
        os.rename(dist_dir, target_dir)

    worker_exe = os.path.join(target_dir, "worker_server.exe")
    if not os.path.exists(worker_exe):
        print(f"ERROR: Compiled worker executable not found at {worker_exe}", file=sys.stderr)
        sys.exit(1)

    print("==================================================")
    print(f"SUCCESS: Worker bundled successfully at:")
    print(f"  {worker_exe}")
    print("==================================================")

if __name__ == "__main__":
    main()
