"""Check the whole test-only Lumina client, including the native OpenGL surface."""
import ctypes as c
from ctypes import wintypes as w
from pathlib import Path
import sys
import time
from PIL import Image

user = c.windll.user32
gdi = c.windll.gdi32
user.SetProcessDPIAware()
_, owner, directory, stage = sys.argv
root = Path(directory)


def pid(hwnd):
    result = w.DWORD()
    user.GetWindowThreadProcessId(hwnd, c.byref(result))
    return result.value


main = 0
while True:
    main = user.FindWindowExW(0, main, "Tauri Window", "Lumina")
    assert main, "Test dashboard not found"
    if pid(main) == int(owner):
        break

if stage in ("cold", "warm"):
    # Start recording before the sidebar click. Only read this test client's
    # composed pixels, never the desktop or a separate editor window.
    client = w.RECT()
    user.GetClientRect(main, c.byref(client))
    width, height = client.right, client.bottom
    dc = user.GetDC(main)
    memory = gdi.CreateCompatibleDC(dc)
    bitmap = gdi.CreateCompatibleBitmap(dc, width, height)
    old = gdi.SelectObject(memory, bitmap)
    pixels = c.create_string_buffer(width * height * 4)
    frames = []
    started = root / (stage + ".time")
    (root / (stage + ".watch")).touch()
    try:
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            assert user.PrintWindow(main, memory, 3)
            stamp = round(time.time() * 1000)
            assert gdi.GetBitmapBits(bitmap, len(pixels), pixels) == len(pixels)
            image = Image.frombytes("RGB", (width, height), pixels.raw, "raw", "BGRX")
            top = image.crop((0, 0, width, min(height, 400)))
            themed = bytes((130, 222, 207)) * 45 in top.tobytes()
            preview = image.resize((300, 160), Image.Resampling.NEAREST)
            colors = preview.crop((60, 25, 290, 145)).convert("L").histogram()
            white, black = sum(colors[244:]), sum(colors[:5])
            frames.append((stamp, white, black, themed, preview))
            if themed and started.exists():
                break
            time.sleep(.016)
    finally:
        gdi.SelectObject(memory, old)
        gdi.DeleteObject(bitmap)
        gdi.DeleteDC(memory)
        user.ReleaseDC(main, dc)
    start = int(started.read_text())
    frames = [f for f in frames if f[0] >= start]
    with (root / (stage + ".csv")).open("w") as log:
        print("ms,white,black,themed", file=log)
        for stamp, white, black, themed, _ in frames:
            print(stamp-start, white, black, int(themed), sep=",", file=log)
    samples = frames[::max(1, len(frames)//15)][:15] + frames[-1:]
    sheet = Image.new("RGB", (1200, 640))
    for i, frame in enumerate(samples):
        sheet.paste(frame[-1], (i%4 * 300, i//4 * 160))
    sheet.save(root / (stage + "-frames.jpg"), quality=92)
    assert frames and frames[-1][3], "No themed frame"
    flashes = [f[0]-start for f in frames if f[1] > 2000 or f[2] > 14000]
    print(stage, frames[-1][0]-start, "ms,", len(frames), "samples,", len(flashes), "blank frames")
    assert not flashes, f"Blank frames at {flashes} ms"
    sys.exit(0)

if stage == "startup":
    # Sample top-level owners from before navigation until the child arrives.
    # Compare only with the editor PID we actually adopted.
    seen = set()

    @c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
    def sample(hwnd, _):
        if user.IsWindowVisible(hwnd):
            flags = w.DWORD()
            c.windll.dwmapi.DwmGetWindowAttribute(hwnd, 14, c.byref(flags), 4)
            # WS_VISIBLE can be set on a DWM-cloaked or offscreen window.
            if not flags.value and user.MonitorFromWindow(hwnd, 0):
                seen.add(pid(hwnd))
        return True

    (root / "watching").touch()
    deadline = time.monotonic() + 35
    while time.monotonic() < deadline:
        user.EnumWindows(sample, 0)
        child = user.FindWindowExW(main, 0, "GLFW30", None)
        if child and user.IsWindowVisible(child):
            assert pid(child) not in seen, "Standalone editor during startup"
            sys.exit(0)
        time.sleep(.008)
    raise AssertionError("No visible docked editor")

editor = user.FindWindowExW(main, 0, "GLFW30", None)
assert editor and user.GetParent(editor) == main
identity = f"{pid(editor)} {editor}"
record = root / "session.txt"
if stage == "tree":
    record.write_text(identity)
else:
    assert record.read_text() == identity, "Lost editor session"

floating = []


@c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
def inspect(hwnd, _):
    if pid(hwnd) == pid(editor) and user.IsWindowVisible(hwnd):
        floating.append(hwnd)
    return True


user.EnumWindows(inspect, 0)
assert not floating, "Standalone editor window"
if stage == "request-window-close":
    assert user.PostMessageW(main, 0x10, 0, 0)
    sys.exit(0)
if stage == "quit":
    # Exercise tray-icon 0.27's right-click handler and dispatch the native
    # Quit menu ID. Only address windows belonging to our disposable PID.
    def owned_window(name):
        hwnd = 0
        while True:
            hwnd = user.FindWindowExW(0, hwnd, name, None)
            if not hwnd or pid(hwnd) == int(owner):
                return hwnd

    tray = owned_window("tray_icon_app")
    assert tray
    process = c.windll.kernel32.OpenProcess(0x100000, False, pid(editor))
    assert process
    try:
        assert user.PostMessageW(tray, 6002, 0, 0x205)
        deadline = time.monotonic() + 4
        command = None
        while time.monotonic() < deadline and not command:
            popup = owned_window("#32768")
            if popup:
                menu = user.SendMessageW(popup, 0x1E1, 0, 0)
                for i in range(user.GetMenuItemCount(menu)):
                    label = c.create_unicode_buffer(128)
                    user.GetMenuStringW(menu, i, label, len(label), 0x400)
                    if label.value.replace("&", "") == "Quit Lumina":
                        command = user.GetMenuItemID(menu, i)
            time.sleep(.02)
        user.PostMessageW(tray, 0x1F, 0, 0)  # WM_CANCELMODE ends the popup loop
        assert command and command > 0, "Quit Lumina tray command not found"
        assert user.PostMessageW(tray, 0x111, command, 0)
        assert c.windll.kernel32.WaitForSingleObject(process, 10000) == 0, "Editor survived tray Quit"
        print("Tray Quit closed the embedded editor")
    finally:
        c.windll.kernel32.CloseHandle(process)
    sys.exit(0)

if stage == "parked":
    assert not user.IsWindowVisible(editor)
    sys.exit(0)

if stage in ("restore", "maximize"):
    user.ShowWindow(main, 9 if stage == "restore" else 3)
    time.sleep(1)
assert bool(user.IsZoomed(main)) == (stage != "restore")
# Caption, system menu, minimize and maximize buttons.
assert user.GetWindowLongW(main, -16) & 0x00CB0000 == 0x00CB0000
if stage == "tree":
    class MonitorInfo(c.Structure):
        _fields_ = [("size", w.DWORD), ("monitor", w.RECT), ("work", w.RECT), ("flags", w.DWORD)]

    monitor = MonitorInfo()
    monitor.size = c.sizeof(monitor)
    assert user.GetMonitorInfoW(user.MonitorFromWindow(main, 2), c.byref(monitor))
    frame = w.RECT()
    assert not c.windll.dwmapi.DwmGetWindowAttribute(main, 9, c.byref(frame), c.sizeof(frame))
    work = monitor.work
    assert (frame.left, frame.top, frame.right, frame.bottom) == (work.left, work.top, work.right, work.bottom)
    print("Dashboard matches work area", work.right - work.left, work.bottom - work.top)
assert user.IsWindowVisible(editor)
cloaked = w.DWORD()
assert not c.windll.dwmapi.DwmGetWindowAttribute(editor, 14, c.byref(cloaked), 4)
assert not cloaked.value

def select_skills():
    # Send PoB's Ctrl+2 to this specific child only. Never send global input.
    for vk, down in [(17, True), (50, True), (50, False), (17, False)]:
        scan = user.MapVirtualKeyW(vk, 0)
        flags = 1 | (scan << 16) | (0 if down else 0xC0000000)
        assert user.PostMessageW(editor, 256 if down else 257, vk, flags)
        time.sleep(.28 if vk == 50 and down else .12)
    time.sleep(.4)

if stage == "skills":
    select_skills()

client, rect = w.RECT(), w.RECT()
user.GetClientRect(main, c.byref(client))
user.GetWindowRect(editor, c.byref(rect))
user.MapWindowPoints(0, main, c.byref(rect), 2)
width, height = client.right, client.bottom
assert 0 <= rect.left < rect.right <= width and 0 <= rect.top < rect.bottom <= height
# PW_CLIENTONLY | PW_RENDERFULLCONTENT. Capturing GLFW alone misses WebView2 occlusion.
dc = user.GetDC(main)
memory = gdi.CreateCompatibleDC(dc)
bitmap = gdi.CreateCompatibleBitmap(dc, width, height)
old = gdi.SelectObject(memory, bitmap)
try:
    # Wait for actual themed content. The GL surface can initially be white.
    deadline = time.monotonic() + 25
    marks = []
    retry_skills_at = time.monotonic() + 1.5
    sent_retry = False
    while not marks and time.monotonic() < deadline:
        assert user.PrintWindow(main, memory, 3)
        pixels = c.create_string_buffer(width * height * 4)
        assert gdi.GetBitmapBits(bitmap, len(pixels), pixels) == len(pixels)
        image = Image.frombytes("RGB", (width, height), pixels.raw, "raw", "BGRX")
        surface = image.crop((rect.left, rect.top, rect.right, rect.bottom))
        # Lumina.lua draws the selected tab's mint underline in (.51, .87, .81).
        # It moves by one tab on Ctrl+2 and stays there across navigation.
        for y in range(min(340, surface.height)):
            row = surface.crop((0, y, surface.width, y + 1)).tobytes()
            index = row.find(bytes((130, 222, 207)) * 45)
            if index >= 0:
                marks.append((index // 3, row.count(bytes((130, 222, 207))), y))
        if marks and stage == "skills":
            tree_start = int((root / "tab.txt").read_text())
            marks = [mark for mark in marks if abs(mark[0] - tree_start - mark[1]) < 24]
        if not marks:
            if stage == "skills" and not sent_retry and time.monotonic() >= retry_skills_at:
                select_skills()
                sent_retry = True
            time.sleep(.4)
    image.save(root / (stage + ".png"))
finally:
    gdi.SelectObject(memory, old)
    gdi.DeleteObject(bitmap)
    gdi.DeleteDC(memory)
    user.ReleaseDC(main, dc)

assert marks, "Missing themed editor pixels"
start, length, y = max(marks, key=lambda pair: pair[1])
marker = root / "tab.txt"
if stage == "tree":
    marker.write_text(str(start))
elif stage != "restore":
    assert abs(start - int(marker.read_text()) - length) < 24, "Skills tab was not retained"
# When unobstructed, also check the physical desktop at the underline.
# Avoid capturing desktop content from any window covering the test.
point = w.POINT(rect.left + start + 10, rect.top + y)
user.ClientToScreen(main, c.byref(point))
if user.WindowFromPoint(point) == editor:
    dc = user.GetDC(0)
    try:
        assert gdi.GetPixel(dc, point.x, point.y) == 0xCFDE82, "Tab hidden on desktop"
        print("Confirmed desktop pixel")
    finally:
        user.ReleaseDC(0, dc)
else:
    print("Desktop covered, verified full client pixels")
print(stage, identity, surface.size, start, length)
