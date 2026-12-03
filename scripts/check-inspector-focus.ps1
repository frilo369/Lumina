# Observe manual inspector opens and closes on Windows while Lumina is running.
param(
    [ValidateRange(1, 3600)][int]$Seconds = 60,
    [int]$LuminaProcessId
)
$ErrorActionPreference = 'Stop'
$apps = @(Get-Process -Name lumina -ErrorAction SilentlyContinue |
    Where-Object { !$LuminaProcessId -or $_.Id -eq $LuminaProcessId })
if ($apps.Count -ne 1) { throw 'Start Lumina. If several copies are running, pass -LuminaProcessId with the intended process ID.' }

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class LuminaFocusCheck {
    private const uint Foreground = 3, Show = 0x8002, Hide = 0x8003;
    private delegate void Callback(IntPtr hook, uint evt, IntPtr window, int obj, int child, uint thread, uint time);
    [StructLayout(LayoutKind.Sequential)]
    private struct Message {
        public IntPtr hwnd; public uint msg; public UIntPtr wParam; public IntPtr lParam;
        public uint time; public int x, y; public uint privateData;
    }
    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetWinEventHook(uint first, uint last, IntPtr module, Callback callback, uint process, uint thread, uint flags);
    [DllImport("user32.dll")] private static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll")] private static extern bool PeekMessage(out Message msg, IntPtr hwnd, uint min, uint max, uint remove);
    [DllImport("user32.dll")] private static extern uint MsgWaitForMultipleObjects(uint count, IntPtr handles, bool all, uint timeout, uint mask);
    [DllImport("user32.dll")] private static extern IntPtr DispatchMessage(ref Message msg);

    public static void Observe(uint pid, int seconds) {
        int opens = 0, closes = 0, activations = 0;
        Callback capture = (hook, evt, window, obj, child, thread, time) => {
            if (obj != 0 || child != 0 || window == IntPtr.Zero) return;
            var title = new StringBuilder(32);
            GetWindowText(window, title, title.Capacity);
            if (title.ToString() != "Lumina overlay") return;
            if (evt == Show) opens++;
            if (evt == Hide) closes++;
            if (evt == Foreground) activations++;
        };
        IntPtr focus = SetWinEventHook(Foreground, Foreground, IntPtr.Zero, capture, pid, 0, 0);
        if (focus == IntPtr.Zero) throw new Win32Exception();
        IntPtr visibility = IntPtr.Zero;
        try {
            visibility = SetWinEventHook(Show, Hide, IntPtr.Zero, capture, pid, 0, 0);
            if (visibility == IntPtr.Zero) throw new Win32Exception();
            Console.WriteLine("Watching for {0} seconds. Open the inspector, select a slot and close it. Open it again and switch windows.", seconds);
            var watch = Stopwatch.StartNew();
            while (watch.Elapsed.TotalSeconds < seconds) {
                MsgWaitForMultipleObjects(0, IntPtr.Zero, false, 100, 0x04FF);
                Message msg;
                while (PeekMessage(out msg, IntPtr.Zero, 0, 0, 1)) DispatchMessage(ref msg);
            }
        } finally {
            if (visibility != IntPtr.Zero) UnhookWinEvent(visibility);
            UnhookWinEvent(focus);
            GC.KeepAlive(capture);
        }
        Console.WriteLine("Inspector shows {0}, hides {1}, foreground activations {2}.", opens, closes, activations);
        if (activations > 0) throw new InvalidOperationException("The inspector took foreground focus.");
        if (opens == 0 || closes == 0) throw new InvalidOperationException("Inconclusive. Repeat with an inspector open and close during observation.");
    }
}
'@
[LuminaFocusCheck]::Observe($apps[0].Id, $Seconds)
