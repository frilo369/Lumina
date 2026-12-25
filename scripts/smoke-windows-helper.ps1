# Native Windows UI helper for scripts/smoke-windows.ps1.
# Runs on an STA thread so WinForms windows, clipboard, hotkeys, and WinEvent hooks work natively.
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

public class SmokeHelper : Form {
    private const uint EVENT_SYSTEM_FOREGROUND = 3;
    private const uint EVENT_OBJECT_SHOW = 0x8002;
    private const uint EVENT_OBJECT_HIDE = 0x8003;
    private const uint WM_CLOSE = 0x0010;
    private const uint SWP_NOZORDER = 0x0004;
    private const uint SWP_NOACTIVATE = 0x0010;
    private const int INPUT_KEYBOARD = 1;
    private const uint KEYEVENTF_KEYUP = 0x0002;

    private delegate void WinEventDelegate(IntPtr hook, uint evt, IntPtr hwnd, int idObj, int idChild, uint thread, uint time);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)]
    private struct POINT { public int X, Y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT {
        public int type;
        public InputUnion u;
    }
    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion {
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public MOUSEINPUT mi;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public UIntPtr dwExtraInfo;
    }
    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT {
        public int dx, dy;
        public uint mouseData, dwFlags, time;
        public UIntPtr dwExtraInfo;
    }

    [DllImport("user32.dll")] private static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventDelegate cb, uint pid, uint tid, uint flags);
    [DllImport("user32.dll")] private static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
    private delegate bool WindowVisitor(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(WindowVisitor visit, IntPtr data);
    private uint watchedPid;
    private IntPtr OwnedWindow(string title) {
        IntPtr match = IntPtr.Zero;
        if (watchedPid == 0) return match;
        EnumWindows((hwnd, data) => {
            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);
            if (pid != watchedPid) return true;
            var text = new StringBuilder(128);
            GetWindowText(hwnd, text, text.Capacity);
            if (!String.Equals(text.ToString(), title, StringComparison.Ordinal)) return true;
            match = hwnd;
            return false;
        }, IntPtr.Zero);
        return match;
    }
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
    [DllImport("user32.dll")] private static extern bool GetClientRect(IntPtr hwnd, out RECT rect);
    [DllImport("user32.dll")] private static extern bool ClientToScreen(IntPtr hwnd, ref POINT point);
    [DllImport("user32.dll")] private static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr hwnd, int id, uint mods, uint vk);
    [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr hwnd, int id);
    [DllImport("user32.dll")] private static extern uint SendInput(uint count, INPUT[] inputs, int size);
    [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
    [StructLayout(LayoutKind.Sequential)]
    private struct Device { public ushort page, usage; public uint flags; public IntPtr target; }
    [DllImport("user32.dll")] private static extern bool RegisterRawInputDevices(Device[] devices, uint count, int size);
    [DllImport("user32.dll")] private static extern uint GetRawInputData(IntPtr input, uint command, byte[] data, ref uint size, uint header);
    private int rawButtons, mouseMessages;
    private POINT initialCursor;
    private bool testingMouse;

    protected override void WndProc(ref Message m) {
        if (testingMouse) {
            if (m.Msg >= 0x201 && m.Msg <= 0x20e) mouseMessages++;
            if (m.Msg == 0xff) { // WM_INPUT, RAWMOUSE.usButtonFlags follows the header and 4 bytes of flags/padding
                uint size = 64, header = (uint)(8 + 2 * IntPtr.Size);
                var data = new byte[size];
                uint read = GetRawInputData(m.LParam, 0x10000003, data, ref size, header);
                if (read != uint.MaxValue && read >= header + 6 && BitConverter.ToInt32(data, 0) == 0)
                    rawButtons |= BitConverter.ToUInt16(data, (int)header + 4);
            }
        }
        base.WndProc(ref m);
    }

    private void Mouse(uint flags, uint data) {
        var input = new INPUT { u = new InputUnion { mi = new MOUSEINPUT { dwFlags = flags, mouseData = data } } };
        if (SendInput(1, new[] { input }, Marshal.SizeOf(typeof(INPUT))) != 1) throw new Exception("Mouse input failed");
    }

    private Form otherWindow;
    private WinEventDelegate hookCb;
    private IntPtr fgHook = IntPtr.Zero;
    private IntPtr visHook = IntPtr.Zero;
    private int overlayShows = 0;
    private int overlayHides = 0;
    private int overlayActivations = 0;
    private IDataObject savedClipboard;
    private uint? testClipboardSequence;

    public SmokeHelper() {
        this.Text = "Lumina Smoke Test Window";
        this.StartPosition = FormStartPosition.Manual;
        this.Location = new Point(120, 120);
        this.Size = new Size(760, 560);
        this.ShowInTaskbar = true;

        otherWindow = new Form();
        otherWindow.Text = "Lumina Smoke Other Window";
        otherWindow.StartPosition = FormStartPosition.Manual;
        otherWindow.Location = new Point(220, 220);
        otherWindow.Size = new Size(420, 320);
        otherWindow.ShowInTaskbar = false;

        this.Shown += (s, e) => {
            otherWindow.Show();
            SetForegroundWindow(this.Handle);
            hookCb = OnWinEvent;
            Console.WriteLine("READY " + System.Diagnostics.Process.GetCurrentProcess().Id + " " + this.Handle.ToInt64() + " " + otherWindow.Handle.ToInt64());
            Console.Out.Flush();
            var reader = new Thread(ReadCommands);
            reader.IsBackground = true;
            reader.Start();
        };
    }

    private void OnWinEvent(IntPtr hook, uint evt, IntPtr hwnd, int idObj, int idChild, uint thread, uint time) {
        if (idObj != 0 || idChild != 0 || hwnd == IntPtr.Zero) return;
        var sb = new StringBuilder(64);
        GetWindowText(hwnd, sb, sb.Capacity);
        if (sb.ToString() != "Lumina overlay") return;
        if (evt == EVENT_OBJECT_SHOW) overlayShows++;
        if (evt == EVENT_OBJECT_HIDE) overlayHides++;
        if (evt == EVENT_SYSTEM_FOREGROUND) overlayActivations++;
    }

    private void ReadCommands() {
        string line;
        while ((line = Console.ReadLine()) != null) {
            var cmd = line;
            if (cmd == "QUIT") {
                this.BeginInvoke((Action)(() => { Cleanup(); Application.Exit(); }));
                break;
            }
            string reply = "";
            try {
                reply = (string)this.Invoke((Func<string>)(() => HandleCommand(cmd)));
            } catch (Exception ex) {
                reply = "ERR " + ex.Message.Replace("\r", " ").Replace("\n", " ");
            }
            Console.WriteLine(reply);
            Console.Out.Flush();
        }
    }

    private void Cleanup() {
        if (testingMouse) SetCursorPos(initialCursor.X, initialCursor.Y);
        if (testClipboardSequence == GetClipboardSequenceNumber()) {
            try {
                if (savedClipboard == null) Clipboard.Clear();
                else Clipboard.SetDataObject(savedClipboard, true);
            } catch (ExternalException) {}
        }
        if (visHook != IntPtr.Zero) { UnhookWinEvent(visHook); visHook = IntPtr.Zero; }
        if (fgHook != IntPtr.Zero) { UnhookWinEvent(fgHook); fgHook = IntPtr.Zero; }
        UnregisterHotKey(this.Handle, 9001);
        if (otherWindow != null && !otherWindow.IsDisposed) otherWindow.Close();
    }

    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
    [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hwnd, int nCmdShow);

    private void ForceFocus(Form form) {
        IntPtr fg = GetForegroundWindow();
        uint curTid = GetCurrentThreadId();
        uint fgPid;
        uint fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out fgPid) : 0;
        bool attached = fgTid != 0 && fgTid != curTid && AttachThreadInput(curTid, fgTid, true);
        try {
            ShowWindow(form.Handle, 9); // SW_RESTORE
            form.TopMost = true;
            BringWindowToTop(form.Handle);
            SetForegroundWindow(form.Handle);
            form.Activate();
            form.TopMost = false;
        } finally {
            if (attached) AttachThreadInput(curTid, fgTid, false);
        }
    }

    private string HandleCommand(string line) {
        var parts = line.Split(new[] { ' ' }, 2);
        var op = parts[0];
        var arg = parts.Length > 1 ? parts[1] : "";

        if (op == "WATCH_PID") {
            uint pid = uint.Parse(arg);
            watchedPid = pid;
            if (visHook != IntPtr.Zero) UnhookWinEvent(visHook);
            if (fgHook != IntPtr.Zero) UnhookWinEvent(fgHook);
            overlayShows = 0; overlayHides = 0; overlayActivations = 0;
            fgHook = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, IntPtr.Zero, hookCb, pid, 0, 0);
            visHook = SetWinEventHook(EVENT_OBJECT_SHOW, EVENT_OBJECT_HIDE, IntPtr.Zero, hookCb, pid, 0, 0);
            return "OK";
        }
        if (op == "HOOK_STATS") {
            return string.Format("OK shows={0} hides={1} activations={2}", overlayShows, overlayHides, overlayActivations);
        }
        if (op == "FOCUS_TEST") {
            ForceFocus(this);
            RECT r; GetWindowRect(this.Handle, out r);
            SetCursorPos((r.Left + r.Right) / 2, (r.Top + r.Bottom) / 2);
            return "OK fg=" + GetForegroundWindow().ToInt64() + " test=" + this.Handle.ToInt64();
        }
        if (op == "FOCUS_OTHER") {
            ForceFocus(otherWindow);
            return "OK fg=" + GetForegroundWindow().ToInt64() + " other=" + otherWindow.Handle.ToInt64();
        }
        if (op == "SET_CLIPBOARD_B64") {
            if (testClipboardSequence != GetClipboardSequenceNumber()) {
                savedClipboard = Clipboard.GetDataObject();
            }
            if (string.IsNullOrEmpty(arg)) {
                Clipboard.Clear();
            } else {
                var text = Encoding.UTF8.GetString(Convert.FromBase64String(arg));
                Clipboard.SetText(text);
            }
            testClipboardSequence = GetClipboardSequenceNumber();
            return "OK";
        }
        if (op == "WATCH_MOUSE") {
            var device = new Device { page = 1, usage = 2, target = Handle };
            if (!GetCursorPos(out initialCursor) || !RegisterRawInputDevices(new[] { device }, 1, Marshal.SizeOf(typeof(Device))))
                return "ERR mouse registration failed";
            testingMouse = true;
            return "OK";
        }
        if (op == "MOUSE_STATS") {
            string result = "OK raw=" + rawButtons + " legacy=" + mouseMessages;
            rawButtons = mouseMessages = 0;
            return result;
        }
        if (op == "TEST_MOUSE" && testingMouse) {
            var args = arg.Split(' ');
            IntPtr expected = args[0] == "hud" ? OwnedWindow("Lumina overlay") : Handle;
            var p = new POINT { X = int.Parse(args[1]), Y = int.Parse(args[2]) };
            if (GetForegroundWindow() != Handle || expected == IntPtr.Zero || GetAncestor(WindowFromPoint(p), 2) != expected)
                return "ERR mouse target changed, foreground=" + GetForegroundWindow() + " expected=" + expected + " hit=" + GetAncestor(WindowFromPoint(p), 2);
            if (!SetCursorPos(p.X, p.Y)) return "ERR cursor unavailable";
            Thread.Sleep(45);
            POINT actual;
            if (!GetCursorPos(out actual) || actual.X != p.X || actual.Y != p.Y || GetForegroundWindow() != Handle ||
                GetAncestor(WindowFromPoint(actual), 2) != expected) return "ERR cursor moved";
            if (args[3] == "wheel") { Mouse(0x800, 120); return "OK"; }
            int i = Array.IndexOf(new[] { "left", "right", "middle", "x1", "x2" }, args[3] == "drag" ? "left" : args[3]);
            if (i < 0) return "ERR unknown button";
            uint down = new uint[] { 2, 8, 32, 128, 128 }[i], data = (uint)Math.Max(0, i - 2);
            int key = new[] { 1, 2, 4, 5, 6 }[i];
            if (GetAsyncKeyState(key) < 0) return "ERR button already down";
            Mouse(down, data);
            try {
                if (args[3] == "drag") {
                    for (int step=1; step<=3; step++) {
                        Thread.Sleep(30);
                        SetCursorPos(p.X + step*6, p.Y);
                    }
                }
                Thread.Sleep(65);
                return "OK held=" + (GetAsyncKeyState(key) < 0 ? "1" : "0");
            } finally { Mouse(down * 2, data); }
        }
        if (op == "HUD_ESCAPE") {
            IntPtr hud = OwnedWindow("Lumina overlay");
            if (hud == IntPtr.Zero || GetForegroundWindow() != hud) return "ERR HUD lost focus";
            var inputs = new INPUT[] { Key(27, 0), Key(27, KEYEVENTF_KEYUP) };
            return "OK sent=" + SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
        }
        if (op == "TEST_KEY") {
            if (GetForegroundWindow() != this.Handle) return "ERR test window lost focus";
            ushort code = ushort.Parse(arg);
            if (code != 8 && code != 13 && code != 27 && code != 50 && code != 52 && code != 97) return "ERR unexpected key";
            var inputs = new INPUT[] { Key(code, 0), Key(code, KEYEVENTF_KEYUP) };
            return "OK sent=" + SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
        }
        if (op == "PROBE_DIGIT") {
            bool free = RegisterHotKey(this.Handle, 9002, 0, 50);
            if (free) UnregisterHotKey(this.Handle, 9002);
            return free ? "OK free=1" : "OK free=0";
        }
        if (op == "SEND_HOTKEY") {
            // Format: mods_csv vk (e.g. "17,16 68" for Ctrl+Shift+D)
            var tok = arg.Split(' ');
            var mods = new List<ushort>();
            foreach (var m in tok[0].Split(',')) if (!string.IsNullOrEmpty(m)) mods.Add(ushort.Parse(m));
            ushort vk = ushort.Parse(tok[1]);
            var inputs = new List<INPUT>();
            foreach (var m in mods) inputs.Add(Key(m, 0));
            inputs.Add(Key(vk, 0));
            inputs.Add(Key(vk, KEYEVENTF_KEYUP));
            for (int i = mods.Count - 1; i >= 0; i--) inputs.Add(Key(mods[i], KEYEVENTF_KEYUP));
            uint sent = SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
            return "OK sent=" + sent;
        }
        if (op == "REG_CONFLICT") {
            // Ctrl(2) | Alt(1) | Shift(4) = 7, VK_F9 = 0x78
            bool ok = RegisterHotKey(this.Handle, 9001, 7, 0x78);
            return ok ? "OK" : "ERR failed";
        }
        if (op == "UNREG_CONFLICT") {
            UnregisterHotKey(this.Handle, 9001);
            return "OK";
        }
        if (op == "WINDOW_STATE") {
            IntPtr hwnd = OwnedWindow(arg);
            bool vis = hwnd != IntPtr.Zero && IsWindowVisible(hwnd);
            RECT r = new RECT();
            uint dpi = 96;
            if (hwnd != IntPtr.Zero) {
                GetWindowRect(hwnd, out r);
                dpi = GetDpiForWindow(hwnd);
            }
            IntPtr fg = GetForegroundWindow();
            var wa = Screen.FromHandle(this.Handle).WorkingArea;
            RECT client;
            var origin = new POINT();
            GetClientRect(this.Handle, out client);
            ClientToScreen(this.Handle, ref origin);
            return string.Format("OK hwnd={0} visible={1} rect={2},{3},{4},{5} dpi={6} fg={7} test={8} work={9},{10},{11},{12} client={13},{14},{15},{16}",
                hwnd.ToInt64(), vis ? 1 : 0, r.Left, r.Top, r.Right, r.Bottom, dpi, fg.ToInt64(), this.Handle.ToInt64(),
                wa.Left, wa.Top, wa.Right, wa.Bottom, origin.X, origin.Y, origin.X + client.Right, origin.Y + client.Bottom);
        }
        if (op == "RESIZE_MAIN") {
            var wh = arg.Split(' ');
            int w = int.Parse(wh[0]), h = int.Parse(wh[1]);
            IntPtr hwnd = OwnedWindow("Lumina");
            if (hwnd == IntPtr.Zero) return "ERR main not found";
            uint dpi = GetDpiForWindow(hwnd);
            double scale = dpi / 96.0;
            int pw = (int)Math.Round(w * scale);
            int ph = (int)Math.Round(h * scale);
            SetWindowPos(hwnd, IntPtr.Zero, 80, 60, pw, ph, SWP_NOZORDER | SWP_NOACTIVATE);
            return "OK dpi=" + dpi + " pw=" + pw + " ph=" + ph;
        }
        if (op == "CLOSE_MAIN") {
            IntPtr hwnd = OwnedWindow("Lumina");
            if (hwnd == IntPtr.Zero) return "ERR main not found";
            if (!PostMessage(hwnd, WM_CLOSE, IntPtr.Zero, IntPtr.Zero)) return "ERR could not post close";
            return "OK";
        }
        return "ERR unknown";
    }

    private static INPUT Key(ushort vk, uint flags) {
        return new INPUT {
            type = INPUT_KEYBOARD,
            u = new InputUnion { ki = new KEYBDINPUT { wVk = vk, dwFlags = flags } }
        };
    }

    [STAThread]
    public static void Main() {
        try { SetProcessDpiAwarenessContext((IntPtr)(-4)); } catch {}
        Application.EnableVisualStyles();
        Application.Run(new SmokeHelper());
    }
}
'@

[SmokeHelper]::Main()
