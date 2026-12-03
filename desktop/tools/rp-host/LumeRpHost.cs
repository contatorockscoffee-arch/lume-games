// lume-rp-host.exe — coloca a janela do motor de Remote Play (chiaki-ng) DENTRO da janela do Lume.
// Código do Lume (não é derivado do chiaki-ng): só usa a API do Windows.
// Como: a janela do motor perde a moldura, vira "janela possuída" pela janela do Lume (some da barra de tarefas,
// minimiza junto, fica sempre logo acima do Lume) e é mantida exatamente sobre a área da tela do PS4.
// (Virar janela-filha com SetParent deixava a imagem preta: o Vulkan do motor para de desenhar.)
// Compilar: tools\rp-host\build.cmd (usa o csc.exe do .NET Framework 4, que vem no Windows).
//
// Protocolo (uma linha por comando no stdin):
//   watch <pid> <hwndDoLume>   acompanha as janelas do processo e embute a principal
//   rect <x> <y> <w> <h>       posição/tamanho em pixels físicos, relativos à área cliente do Lume
//   show | hide | focus | quit
// Eventos no stdout: "embedded <hwnd> <titulo>", "exited", "log <texto>".
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class LumeRpHost {
  delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint cmd);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr child, IntPtr parent);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr hwnd, int index);
  [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern IntPtr SetWindowLongPtr(IntPtr hwnd, int index, IntPtr value);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int cmd);
  [DllImport("user32.dll")] static extern IntPtr SetFocus(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hwnd, ref POINT p);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }

  const int GWL_STYLE = -16, GWL_EXSTYLE = -20;
  const long WS_CHILD = 0x40000000L, WS_POPUP = 0x80000000L, WS_CAPTION = 0x00C00000L, WS_THICKFRAME = 0x00040000L,
             WS_SYSMENU = 0x00080000L, WS_MINIMIZEBOX = 0x00020000L, WS_MAXIMIZEBOX = 0x00010000L, WS_VISIBLE = 0x10000000L,
             WS_CLIPSIBLINGS = 0x04000000L;
  const long WS_EX_APPWINDOW = 0x00040000L, WS_EX_WINDOWEDGE = 0x100L, WS_EX_CLIENTEDGE = 0x200L, WS_EX_DLGMODALFRAME = 0x1L, WS_EX_TOOLWINDOW = 0x80L;
  const uint SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, SWP_FRAMECHANGED = 0x20, SWP_SHOWWINDOW = 0x40, SWP_NOMOVE = 0x2, SWP_NOSIZE = 0x1;
  const uint GW_OWNER = 4;
  const int GWLP_HWNDPARENT = -8;
  static int lastX = int.MinValue, lastY = int.MinValue;

  static readonly object gate = new object();
  static IntPtr parent = IntPtr.Zero, embedded = IntPtr.Zero;
  static int targetPid = 0, x = 0, y = 0, w = 1280, h = 720;
  static bool visible = true;

  static void Emit(string line) { lock (gate) { Console.Out.WriteLine(line); Console.Out.Flush(); } }

  static List<IntPtr> TopWindows(int pid) {
    var list = new List<IntPtr>();
    EnumWindows((hwnd, l) => {
      uint p; GetWindowThreadProcessId(hwnd, out p);
      if (p == (uint)pid && IsWindowVisible(hwnd) && GetWindow(hwnd, GW_OWNER) == IntPtr.Zero) {
        long ex = GetWindowLongPtr(hwnd, GWL_EXSTYLE).ToInt64();
        if ((ex & WS_EX_TOOLWINDOW) == 0) list.Add(hwnd);
      }
      return true;
    }, IntPtr.Zero);
    return list;
  }
  static int Area(IntPtr hwnd) { RECT r; GetWindowRect(hwnd, out r); return Math.Max(0, r.Right - r.Left) * Math.Max(0, r.Bottom - r.Top); }
  static string Title(IntPtr hwnd) { var sb = new StringBuilder(256); GetWindowText(hwnd, sb, 256); return sb.ToString().Replace('\n', ' '); }

  static void Embed(IntPtr hwnd) {
    long style = GetWindowLongPtr(hwnd, GWL_STYLE).ToInt64();
    style &= ~(WS_CHILD | WS_CAPTION | WS_THICKFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX);
    style |= WS_POPUP | (visible ? WS_VISIBLE : 0);
    SetWindowLongPtr(hwnd, GWL_STYLE, new IntPtr(style));
    long ex = GetWindowLongPtr(hwnd, GWL_EXSTYLE).ToInt64();
    ex &= ~(WS_EX_APPWINDOW | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_DLGMODALFRAME);
    ex |= WS_EX_TOOLWINDOW;   // sem botão próprio na barra de tarefas
    SetWindowLongPtr(hwnd, GWL_EXSTYLE, new IntPtr(ex));
    SetWindowLongPtr(hwnd, GWLP_HWNDPARENT, parent);   // dono = janela do Lume
    embedded = hwnd;
    Place();
    Emit("embedded " + hwnd.ToInt64() + " " + Title(hwnd));
  }
  static void Place() {
    if (embedded == IntPtr.Zero || !IsWindow(embedded)) return;
    if (!visible || IsIconic(parent)) { ShowWindow(embedded, 0); return; }
    var origin = new POINT(); ClientToScreen(parent, ref origin);   // canto da área cliente do Lume na tela
    lastX = origin.X; lastY = origin.Y;
    SetWindowPos(embedded, IntPtr.Zero, origin.X + x, origin.Y + y, Math.Max(1, w), Math.Max(1, h), SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_NOZORDER | SWP_SHOWWINDOW);
  }
  static void Focus() {
    if (embedded == IntPtr.Zero || !IsWindow(embedded)) return;
    uint pid; uint other = GetWindowThreadProcessId(embedded, out pid), me = GetCurrentThreadId();
    AttachThreadInput(me, other, true);
    SetForegroundWindow(embedded); SetFocus(embedded);
    AttachThreadInput(me, other, false);
  }

  static void Watch() {
    while (true) {
      Thread.Sleep(60);
      int pid; lock (gate) pid = targetPid;
      if (pid == 0) continue;
      bool alive;
      try { alive = !Process.GetProcessById(pid).HasExited; } catch { alive = false; }
      if (!alive) { Emit("exited"); Environment.Exit(0); }
      lock (gate) {
        if (embedded != IntPtr.Zero && IsWindow(embedded)) {
          // acompanha a janela do Lume (mover, minimizar, restaurar)
          var o = new POINT(); ClientToScreen(parent, ref o);
          bool shouldShow = visible && !IsIconic(parent);
          // 2.3.0: o chiaki-ng às vezes devolve a janela para a posição salva dele logo depois de abrir: recoloca.
          bool moved = false;
          if (shouldShow) { RECT r; GetWindowRect(embedded, out r); moved = r.Left != o.X + x || r.Top != o.Y + y || r.Right - r.Left != Math.Max(1, w) || r.Bottom - r.Top != Math.Max(1, h); }
          if (o.X != lastX || o.Y != lastY || shouldShow != IsWindowVisible(embedded) || moved) Place();
          if (IsWindowVisible(embedded) || !visible || IsIconic(parent)) continue;
        }
        IntPtr best = IntPtr.Zero; int bestArea = 0;
        foreach (var hwnd in TopWindows(pid)) { if (hwnd == embedded) continue; int a = Area(hwnd); if (a > bestArea) { best = hwnd; bestArea = a; } }
        if (best != IntPtr.Zero && bestArea >= 200 * 150) Embed(best);
      }
    }
  }

  static int Main() {
    try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }   // per-monitor v2: pixels físicos, como o Lume
    var watcher = new Thread(Watch); watcher.IsBackground = true; watcher.Start();
    string line;
    while ((line = Console.In.ReadLine()) != null) {
      var p = line.Trim().Split(' ');
      try {
        lock (gate) {
          switch (p[0]) {
            case "watch": targetPid = int.Parse(p[1]); parent = new IntPtr(long.Parse(p[2])); break;
            case "rect": x = int.Parse(p[1]); y = int.Parse(p[2]); w = int.Parse(p[3]); h = int.Parse(p[4]); Place(); break;
            case "show": visible = true; Place(); break;
            case "hide": visible = false; Place(); break;
            case "focus": Focus(); break;
            case "quit": return 0;
          }
        }
      } catch (Exception e) { Emit("log erro " + e.Message); }
    }
    return 0;
  }
}
