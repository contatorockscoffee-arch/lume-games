// lume-sala.exe: ajudante do Modo TV. Fica ligado só enquanto um streaming ou o Kodi está na frente do Lume.
//  - botão Início do controle de TV (tecla "página inicial" do navegador) ou Ctrl+Alt+H: escreve "inicio";
//  - Select + Start (Back + Start) por 0,8 s num controle de videogame XInput: escreve "inicio";
//  - com --mouse, o controle de videogame vira mouse: analógico esquerdo move, direito rola, A clica,
//    B volta, X pausa (espaço), direcional = setas;
//  - com --frente <janela>, só traz a janela do Lume para a frente e sai.
// Só usa RegisterHotKey para as duas teclas: não lê o teclado. Fecha quando o Lume fecha a entrada padrão.
// Montado pelo workflow do desktop com o csc do Windows (C# 5).
using System;
using System.Runtime.InteropServices;
using System.Threading;

static class LumeSala
{
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr wParam, lParam; public uint time; public POINT pt; }
    [StructLayout(LayoutKind.Sequential)] struct GAMEPAD { public ushort buttons; public byte lt, rt; public short lx, ly, rx, ry; }
    [StructLayout(LayoutKind.Sequential)] struct STATE { public uint packet; public GAMEPAD pad; }
    [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public int mouseData; public uint flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION u; }

    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hWnd, int id, uint mod, uint vk);
    [DllImport("user32.dll")] static extern bool PeekMessage(out MSG msg, IntPtr hWnd, uint min, uint max, uint remove);
    [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] inputs, int size);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint de, uint para, bool liga);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("xinput1_4.dll")] static extern uint XInputGetState(uint index, out STATE state);

    const uint WM_HOTKEY = 0x0312, MOD_ALT = 1, MOD_CONTROL = 2, MOD_NOREPEAT = 0x4000;
    const ushort UP = 0x1, DOWN = 0x2, LEFT = 0x4, RIGHT = 0x8, START = 0x10, BACK = 0x20, A = 0x1000, B = 0x2000, X = 0x4000;

    static void Mouse(uint flags, int dx, int dy, int data)
    {
        var i = new INPUT[1]; i[0].type = 0;
        i[0].u.mi.flags = flags; i[0].u.mi.dx = dx; i[0].u.mi.dy = dy; i[0].u.mi.mouseData = data;
        SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
    }
    static void Tecla(ushort vk, bool baixa)
    {
        var i = new INPUT[1]; i[0].type = 1;
        i[0].u.ki.vk = vk; i[0].u.ki.flags = (baixa ? 0u : 2u) | ((vk >= 0x25 && vk <= 0x28) || vk == 0xA6 ? 1u : 0u);
        SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
    }
    // O Windows só deixa trocar a janela da frente quem acabou de receber um comando. Um toque em Alt e ligar-se por um
    // instante à fila da janela da frente dão essa permissão.
    static bool Frente(IntPtr janela)
    {
        uint pid, minha = GetCurrentThreadId(), dona = GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        bool ligado = dona != 0 && dona != minha && AttachThreadInput(minha, dona, true);
        Tecla(0x12, true); Tecla(0x12, false);
        BringWindowToTop(janela);
        bool foi = SetForegroundWindow(janela);
        if (ligado) AttachThreadInput(minha, dona, false);
        return foi;
    }
    static void Inicio() { Console.WriteLine("inicio"); Console.Out.Flush(); }

    // -1 a 1, com folga no meio e curva: pouco empurrão anda devagar, para acertar botões pequenos.
    static double Eixo(short v)
    {
        double n = v / 32767.0, m = Math.Abs(n);
        if (m < 0.22) return 0;
        m = Math.Min(1, (m - 0.22) / 0.78);
        return Math.Sign(n) * m * m;
    }

    static int Main(string[] args)
    {
        bool mouse = Array.IndexOf(args, "--mouse") >= 0;
        if (Array.IndexOf(args, "--selftest") >= 0)
        {
            STATE s; bool xinput = true;
            try { XInputGetState(0, out s); } catch (DllNotFoundException) { xinput = false; }
            Console.WriteLine("lume-sala ok; xinput=" + xinput + "; input=" + Marshal.SizeOf(typeof(INPUT)));
            return 0;
        }
        int f = Array.IndexOf(args, "--frente");
        long alvo;
        if (f >= 0 && f + 1 < args.Length && long.TryParse(args[f + 1], out alvo)) return Frente(new IntPtr(alvo)) ? 0 : 1;
        var pai = new Thread(() => { try { while (Console.In.Read() >= 0) { } } catch { } Environment.Exit(0); });
        pai.IsBackground = true; pai.Start();

        RegisterHotKey(IntPtr.Zero, 1, MOD_NOREPEAT, 0xAC);                              // VK_BROWSER_HOME
        RegisterHotKey(IntPtr.Zero, 2, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, 0x48);      // Ctrl+Alt+H

        ushort[] botoes = { B, X, UP, DOWN, LEFT, RIGHT };
        ushort[] teclas = { 0xA6, 0x20, 0x26, 0x28, 0x25, 0x27 };
        ushort antes = 0; int juntos = 0; double restoX = 0, restoY = 0, restoRoda = 0; bool xok = true;
        while (true)
        {
            MSG msg;
            while (PeekMessage(out msg, IntPtr.Zero, 0, 0, 1)) if (msg.message == WM_HOTKEY) Inicio();

            ushort agora = 0; double lx = 0, ly = 0, ry = 0;
            if (xok) try
            {
                for (uint p = 0; p < 4; p++)
                {
                    STATE s;
                    if (XInputGetState(p, out s) != 0) continue;
                    agora |= s.pad.buttons;
                    lx += Eixo(s.pad.lx); ly += Eixo(s.pad.ly); ry += Eixo(s.pad.ry);
                }
            }
            catch (DllNotFoundException) { xok = false; }

            bool combo = (agora & (BACK | START)) == (BACK | START);
            juntos = combo ? juntos + 1 : 0;
            if (juntos == 50) Inicio();                                                 // ~0,8 s

            if (mouse)
            {
                restoX += lx * 20; restoY -= ly * 20; restoRoda += ry * 14;
                int dx = (int)restoX, dy = (int)restoY, roda = (int)restoRoda;
                restoX -= dx; restoY -= dy; restoRoda -= roda;
                if (dx != 0 || dy != 0) Mouse(0x0001, dx, dy, 0);
                if (roda != 0) Mouse(0x0800, 0, 0, roda);
                ushort apertou = (ushort)(agora & ~antes), soltou = (ushort)(antes & ~agora);
                if ((apertou & A) != 0) Mouse(0x0002, 0, 0, 0);
                if ((soltou & A) != 0) Mouse(0x0004, 0, 0, 0);
                for (int i = 0; i < botoes.Length; i++)
                {
                    if ((apertou & botoes[i]) != 0) Tecla(teclas[i], true);
                    if ((soltou & botoes[i]) != 0) Tecla(teclas[i], false);
                }
            }
            antes = agora;
            Thread.Sleep(16);
        }
    }
}
