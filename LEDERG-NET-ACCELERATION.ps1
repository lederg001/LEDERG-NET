param(
  [ValidateSet('menu','on','off')][string]$Action = 'menu',
  [ValidateSet('Auto','Cloudflare','Google','Quad9')][string]$Resolver = 'Auto',
  [ValidateSet('uk','en','ru')][string]$Language = 'ru',
  [switch]$Service,
  [string]$LogPath = ''
)
$ErrorActionPreference = 'Stop'
try {
  & "$env:SystemRoot\System32\chcp.com" 65001 *> $null
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  [Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
} catch {}
if ($env:LED_NET_ACCEL_LANG -match '^(uk|en|ru)$') { $Language = $env:LED_NET_ACCEL_LANG }

$Root = Join-Path $env:LOCALAPPDATA 'LEDERG\NET-ACCELERATION'
$PacPath = Join-Path $Root 'lederg-net-acceleration.pac'
$StatePath = Join-Path $Root 'acceleration-state.json'
$ServiceOutPath = Join-Path $Root 'proxy-service.out.log'
$ServiceErrPath = Join-Path $Root 'proxy-service.err.log'
$ProxyAddress = '176.111.37.5'
$ProxyPort = 39811
$LocalProxyAddress = '127.0.0.1'
$LocalProxyPort = 39181
$InternetSettingsPath = 'Software\Microsoft\Windows\CurrentVersion\Internet Settings'
$RunKeyPath = 'Software\Microsoft\Windows\CurrentVersion\Run'
$RunValueName = 'LEDERG NET Acceleration'
$ScriptPath = $PSCommandPath
if (-not $LogPath) { $LogPath = Join-Path $Root 'acceleration.log' }

$Text = @{
  uk = @{ title='LEDERG NET ACCELERATION'; menu='ГОЛОВНЕ МЕНЮ'; enable='Увімкнути прискорення LEDERG NET'; disable='Вимкнути прискорення та відновити налаштування'; exit='Вийти'; choose='Ваш вибір'; dnsTitle='АВТОМАТИЧНИЙ ВИБІР DNS'; dnsAuto='Спочатку перевіряємо Google DNS, потім резервні Cloudflare і Quad9'; dnsCloudflare='Cloudflare DNS over HTTPS (резервний)'; dnsGoogle='Google Public DNS over HTTPS (основний)'; dnsQuad9='Quad9 DNS over TLS'; dnsChoose='Оберіть DNS (1-4)'; checking='Перевіряємо HTTP CONNECT проксі без авторизації...'; resolverOk='DNS-резолвер відповідає'; resolverWarn='DNS не відповідає. Спробуємо резервні DNS та DNS через проксі.'; proxy='Проксі-маршрут'; starting='Запускаємо локальний захищений міст...'; connected='Локальний міст активний.'; configured='Прискорення LEDERG NET увімкнено.'; scope='Через DNS + проксі проходять лише домени LEDERG.'; other='Інші сайти та системні DNS не змінюються.'; warnProxy='Проксі не пройшов перевірку. PAC зберігає резервний маршрут через HTTP-проксі.'; bridgeNotReady='Локальний міст не відповідає. Перевірте журнал.'; disabled='Прискорення вимкнено, попередні налаштування відновлено.'; saved='Журнал'; press='Натисніть Enter, щоб повернутися до меню.'; error='ПОМИЛКА'; resolverChoice='Обраний DNS'; resource='Лише LEDERG-трафік проходить через міст. До 16 одночасних тунелів, DNS-кеш до 128 записів, короткі буфери; у простої CPU майже не використовується.'; proxyOnline='HTTP CONNECT 200 — ПРОКСІ ПРАЦЮЄ БЕЗ ЛОГІНУ'; proxyOffline='НЕДОСТУПНИЙ'; proxyAuth='Проксі вимагає авторизацію (HTTP 407). Логін і пароль не надсилаються.'; proxyFail='HTTP CONNECT до 176.111.37.5:39811 не пройшов перевірку. Налаштування Windows не змінено.'; dnsFirstRequest='DNS обирається під час запуску, а результати кешуються на 120 секунд.'; bridgePortBusy='Локальний порт {0} уже зайнятий іншою програмою. Закрийте її та повторіть запуск.'; bridgeFailed='Не вдалося запустити локальний міст. Подробиці: {0}' }
  en = @{ title='LEDERG NET ACCELERATION'; menu='MAIN MENU'; enable='Enable LEDERG NET acceleration'; disable='Disable acceleration and restore settings'; exit='Exit'; choose='Select'; dnsTitle='AUTOMATIC DNS SELECTION'; dnsAuto='Testing Google DNS first, then Cloudflare and Quad9 backups'; dnsCloudflare='Cloudflare DNS over HTTPS (backup)'; dnsGoogle='Google Public DNS over HTTPS (primary)'; dnsQuad9='Quad9 DNS over TLS'; dnsChoose='Select DNS (1-4)'; checking='Verifying unauthenticated HTTP CONNECT to the upstream proxy...'; resolverOk='DNS resolver responds'; resolverWarn='DNS resolver did not respond. Trying backup resolvers and proxy-side DNS.'; proxy='Proxy route'; starting='Starting the local secure bridge...'; connected='Local bridge is online.'; configured='LEDERG NET acceleration is enabled.'; scope='Only LEDERG domains use DNS + proxy routing.'; other='Other websites and system DNS settings remain unchanged.'; warnProxy='Proxy check failed. PAC keeps the upstream HTTP proxy as its fallback.'; bridgeNotReady='The local bridge is not responding. Check the log.'; disabled='Acceleration is disabled and previous settings have been restored.'; saved='Log'; press='Press Enter to return to the menu.'; error='ERROR'; resolverChoice='Selected DNS'; resource='Only LEDERG traffic uses the bridge. No background traffic or relay for other users is created. Up to 16 concurrent tunnels, DNS cache capped at 128 entries, small relay buffers; almost no CPU while idle.'; proxyOnline='HTTP CONNECT 200 — PROXY ONLINE, NO AUTH'; proxyOffline='UNAVAILABLE'; proxyAuth='The proxy requires authentication (HTTP 407). No username or password is sent.'; proxyFail='Unauthenticated HTTP CONNECT to 176.111.37.5:39811 failed. Windows settings were not changed.'; dnsFirstRequest='DNS is selected at startup; answers are cached for 120 seconds.'; bridgePortBusy='Local port {0} is already used by another application. Close it and try again.'; bridgeFailed='The local bridge could not start. Details: {0}' }
  ru = @{ title='LEDERG NET ACCELERATION'; menu='ГЛАВНОЕ МЕНЮ'; enable='Включить ускорение LEDERG NET'; disable='Отключить ускорение и восстановить настройки'; exit='Выход'; choose='Ваш выбор'; dnsTitle='АВТОМАТИЧЕСКИЙ ВЫБОР DNS'; dnsAuto='Сначала проверяем Google DNS, затем резервные Cloudflare и Quad9'; dnsCloudflare='Cloudflare DNS over HTTPS (резервный)'; dnsGoogle='Google Public DNS over HTTPS (основной)'; dnsQuad9='Quad9 DNS over TLS'; dnsChoose='Выберите DNS (1-4)'; checking='Проверяем HTTP CONNECT к прокси без авторизации...'; resolverOk='DNS-резолвер отвечает'; resolverWarn='DNS не ответил. Проверим резервные DNS и DNS через прокси.'; proxy='Маршрут через прокси'; starting='Запускаем локальный защищённый мост...'; connected='Локальный мост работает.'; configured='Ускорение LEDERG NET включено.'; scope='Через DNS + прокси проходят только домены LEDERG.'; other='Другие сайты и системные DNS не изменяются.'; warnProxy='Прокси не прошёл проверку. PAC сохраняет резервный маршрут через HTTP-прокси.'; bridgeNotReady='Локальный мост не отвечает. Проверьте журнал.'; disabled='Ускорение отключено, предыдущие настройки восстановлены.'; saved='Журнал'; press='Нажмите Enter, чтобы вернуться в меню.'; error='ОШИБКА'; resolverChoice='Выбранный DNS'; resource='Через мост идёт только трафик LEDERG. До 16 одновременных туннелей, DNS-кеш до 128 записей, небольшие буферы; в простое CPU почти не используется.'; proxyOnline='HTTP CONNECT 200 — ПРОКСИ РАБОТАЕТ БЕЗ ЛОГИНА'; proxyOffline='НЕДОСТУПЕН'; proxyAuth='Прокси требует авторизацию (HTTP 407). Логин и пароль не отправляются.'; proxyFail='Проверка HTTP CONNECT к 176.111.37.5:39811 не пройдена. Настройки Windows не изменены.'; dnsFirstRequest='DNS выбирается при запуске, результаты кешируются на 120 секунд.'; bridgePortBusy='Локальный порт {0} уже занят другой программой. Закройте её и повторите запуск.'; bridgeFailed='Не удалось запустить локальный мост. Подробности: {0}' }
}
function T { param([string]$Key); return [string]$Text[$Language][$Key] }
function Write-Status { param([string]$Message,[ConsoleColor]$Color=[ConsoleColor]::Gray); Write-Host $Message -ForegroundColor $Color }
function Save-Utf8 { param([string]$Path,[string]$Content); [System.IO.File]::WriteAllText($Path,$Content,(New-Object System.Text.UTF8Encoding($false))) }
$BridgeSource = @'
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Net.Security;
using System.Security.Authentication;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;

public static class LEDERGAccelerationBridge
{
    private const string ProxyIp = "176.111.37.5";
    private const int ProxyPort = 39811;
    private static string _resolver = "Auto";
    private static string _logPath = "";
    private static TcpListener _listener;
    private static readonly SemaphoreSlim ClientSlots = new SemaphoreSlim(16, 16);
    private static readonly object CacheLock = new object();
    private static readonly Dictionary<string, CacheEntry> Cache = new Dictionary<string, CacheEntry>(StringComparer.OrdinalIgnoreCase);
    private static readonly object LogLock = new object();

    private sealed class CacheEntry { public string Address; public DateTime Expires; }
    private sealed class TlsChannel { public TcpClient Client; public SslStream Stream; }

    public static string ResolveForTest(string host, string preference, string logPath)
    {
        _resolver = preference; _logPath = logPath; return ResolveHost(host);
    }

    public static string SelectResolver(string host, string logPath)
    {
        _logPath = logPath;
        _resolver = "Auto";
        string[] providers = new string[] { "Google", "Cloudflare", "Quad9" };
        foreach (string provider in providers)
        {
            try
            {
                string address = provider == "Cloudflare" ? ResolveCloudflare(host) :
                                 provider == "Google" ? ResolveGoogle(host) : ResolveQuad9(host);
                if (!String.IsNullOrEmpty(address) && IsPublicIPv4(address))
                {
                    _resolver = provider;
                    StoreCache(host, address);
                    Log("DNS SELECTED provider=" + provider + " host=" + host + " ip=" + address);
                    return provider;
                }
            }
            catch (Exception ex) { Log("DNS SELECT " + provider + " failed: " + ex.GetType().Name); }
        }
        Log("DNS SELECT FAILED: Google, Cloudflare and Quad9 are unavailable; proxy will not be enabled");
        return "Unavailable";
    }

    public static string CheckProxy()
    {
        TcpClient client = null;
        try
        {
            client = ConnectTcp(ProxyIp, ProxyPort, 4000);
            NetworkStream network = client.GetStream();
            network.ReadTimeout = 5000; network.WriteTimeout = 5000;
            string request = "CONNECT lederg-net.cc.cd:443 HTTP/1.1\r\n" +
                             "Host: lederg-net.cc.cd:443\r\nProxy-Connection: close\r\n\r\n";
            byte[] bytes = Encoding.ASCII.GetBytes(request);
            network.Write(bytes, 0, bytes.Length); network.Flush();
            string response = ReadHeader(network, 8192);
            Match status = Regex.Match(response, "^HTTP/\\d\\.\\d\\s+(?<code>\\d{3})\\b", RegexOptions.IgnoreCase);
            if (!status.Success) { Log("PROXY CHECK invalid response"); return "UNAVAILABLE"; }
            int code = Int32.Parse(status.Groups["code"].Value);
            if (code == 200) { Log("PROXY CHECK ONLINE HTTP CONNECT=200 no-auth"); return "ONLINE"; }
            if (code == 407) { Log("PROXY CHECK AUTH_REQUIRED HTTP 407"); return "AUTH_REQUIRED"; }
            Log("PROXY CHECK REJECTED HTTP " + code);
            return "REJECTED";
        }
        catch (Exception ex) { Log("PROXY CHECK FAILED " + ex.GetType().Name); return "UNAVAILABLE"; }
        finally { if (client != null) try { client.Close(); } catch { } }
    }

    public static void Run(int port, string resolver, string logPath)
    {
        _resolver = resolver; _logPath = logPath;
        _listener = new TcpListener(IPAddress.Loopback, port);
        _listener.Start(64);
        Log("LISTEN 127.0.0.1:" + port + " resolver=" + resolver);
        while (true)
        {
            TcpClient client = _listener.AcceptTcpClient();
            if (!ClientSlots.Wait(0))
            {
                try { WriteHttpError(client.GetStream(), 503, "LEDERG NET acceleration is busy; retry shortly"); } catch { }
                try { client.Close(); } catch { }
                continue;
            }
            bool queued = ThreadPool.QueueUserWorkItem(delegate(object state)
            {
                try { HandleClient((TcpClient)state); }
                finally { ClientSlots.Release(); }
            }, client);
            if (!queued) { ClientSlots.Release(); try { client.Close(); } catch { } }
        }
    }

    private static void HandleClient(TcpClient local)
    {
        try
        {
            local.NoDelay = true;
            NetworkStream localStream = local.GetStream();
            localStream.ReadTimeout = 12000;
            string header = ReadHeader(localStream, 16384);
            if (String.IsNullOrEmpty(header)) { local.Close(); return; }
            string[] parts = header.Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 3 || !String.Equals(parts[0], "CONNECT", StringComparison.OrdinalIgnoreCase))
            {
                WriteHttpError(localStream, 405, "HTTPS CONNECT is required"); local.Close(); return;
            }

            string authority = parts[1];
            int separator = authority.LastIndexOf(':');
            if (separator <= 0) { WriteHttpError(localStream, 400, "Invalid CONNECT target"); local.Close(); return; }
            string host = authority.Substring(0, separator).Trim('[', ']').TrimEnd('.').ToLowerInvariant();
            int port;
            if (!Int32.TryParse(authority.Substring(separator + 1), out port) || port != 443 || !IsAllowedHost(host))
            {
                WriteHttpError(localStream, 403, "Target is not allowed by LEDERG NET Acceleration"); local.Close(); return;
            }

            TcpClient upstream = null;
            NetworkStream upstreamStream = null;
            string address = ResolveHost(host);
            bool connected = false;
            if (!String.IsNullOrEmpty(address) && IsPublicIPv4(address))
            {
                connected = TryOpenUpstreamTunnel(address, port, out upstream, out upstreamStream);
                if (connected) Log("TUNNEL DNS=" + _resolver + " HOST=" + host + " IP=" + address);
            }
            if (!connected)
            {
                connected = TryOpenUpstreamTunnel(host, port, out upstream, out upstreamStream);
                if (connected) Log("TUNNEL REMOTE-DNS HOST=" + host);
            }
            if (!connected)
            {
                Log("PROXY ROUTES FAILED HOST=" + host);
                WriteHttpError(localStream, 502, "LEDERG NET upstream routes are unavailable");
                local.Close();
                return;
            }

            byte[] established = Encoding.ASCII.GetBytes("HTTP/1.1 200 Connection Established\r\nProxy-Agent: LEDERG-NET-ACCELERATION\r\n\r\n");
            localStream.Write(established, 0, established.Length);
            localStream.Flush();
            Relay(local, upstream);
        }
        catch (Exception ex) { Log("CLIENT ERROR " + ex.GetType().Name + ": " + ex.Message); try { local.Close(); } catch { } }
    }

    private static bool IsAllowedHost(string host)
    {
        if (host == "lederg-net.cc.cd" || host == "ledmail.cc.cd" || host == "lederg-core.lederg.workers.dev") return true;
        return Regex.IsMatch(host, "^lederg-neiro-edge\\.[a-z0-9-]+\\.workers\\.dev$", RegexOptions.IgnoreCase);
    }

    private static bool TryOpenUpstreamTunnel(string target, int port, out TcpClient upstream, out NetworkStream stream)
    {
        upstream = null; stream = null; TcpClient client = null;
        try
        {
            client = ConnectTcp(ProxyIp, ProxyPort, 5500);
            NetworkStream network = client.GetStream();
            network.ReadTimeout = 12000; network.WriteTimeout = 12000;
            string request = "CONNECT " + target + ":" + port + " HTTP/1.1\r\n" +
                             "Host: " + target + ":" + port + "\r\nProxy-Connection: Keep-Alive\r\n\r\n";
            byte[] bytes = Encoding.ASCII.GetBytes(request);
            network.Write(bytes, 0, bytes.Length); network.Flush();
            string response = ReadHeader(network, 8192);
            if (!Regex.IsMatch(response, "^HTTP/\\d\\.\\d\\s+200\\b", RegexOptions.IgnoreCase)) { client.Close(); return false; }
            upstream = client; stream = network; return true;
        }
        catch { if (client != null) try { client.Close(); } catch { } return false; }
    }

    private static TcpClient ConnectTcp(string host, int port, int timeoutMs)
    {
        TcpClient client = new TcpClient(); IAsyncResult result = null;
        try
        {
            result = client.BeginConnect(host, port, null, null);
            if (!result.AsyncWaitHandle.WaitOne(timeoutMs)) throw new TimeoutException("TCP connect timeout");
            client.EndConnect(result); client.NoDelay = true; return client;
        }
        catch { client.Close(); throw; }
        finally { if (result != null) try { result.AsyncWaitHandle.Close(); } catch { } }
    }

    private static string ResolveHost(string host)
    {
        lock (CacheLock)
        {
            CacheEntry cached;
            if (Cache.TryGetValue(host, out cached) && cached.Expires > DateTime.UtcNow) return cached.Address;
        }
        if (_resolver == "Auto")
        {
            Log("DNS ERROR host=" + host + " (no resolver selected)");
            return null;
        }
        string[] order;
        if (_resolver == "Google") order = new string[] { "Google", "Cloudflare", "Quad9" };
        else if (_resolver == "Cloudflare") order = new string[] { "Cloudflare", "Google", "Quad9" };
        else if (_resolver == "Quad9") order = new string[] { "Quad9", "Google", "Cloudflare" };
        else order = new string[] { "Google", "Cloudflare", "Quad9" };

        foreach (string provider in order)
        {
            try
            {
                string address = provider == "Cloudflare" ? ResolveCloudflare(host) :
                                provider == "Google" ? ResolveGoogle(host) : ResolveQuad9(host);
                if (!String.IsNullOrEmpty(address) && IsPublicIPv4(address))
                {
                    StoreCache(host, address);
                    Log("DNS OK provider=" + provider + " host=" + host + " ip=" + address);
                    return address;
                }
            }
            catch (Exception ex) { Log("DNS " + provider + " failed for " + host + ": " + ex.GetType().Name); }
        }
        Log("DNS FALLBACK host=" + host + " (upstream proxy will resolve hostname)");
        return null;
    }

    private static void StoreCache(string host, string address)
    {
        lock (CacheLock)
        {
            DateTime now = DateTime.UtcNow;
            List<string> expired = new List<string>();
            foreach (KeyValuePair<string, CacheEntry> item in Cache)
                if (item.Value.Expires <= now) expired.Add(item.Key);
            foreach (string key in expired) Cache.Remove(key);
            if (Cache.Count >= 128)
            {
                string oldestKey = null; DateTime oldestExpiry = DateTime.MaxValue;
                foreach (KeyValuePair<string, CacheEntry> item in Cache)
                    if (item.Value.Expires < oldestExpiry) { oldestExpiry = item.Value.Expires; oldestKey = item.Key; }
                if (oldestKey != null) Cache.Remove(oldestKey);
            }
            Cache[host] = new CacheEntry { Address = address, Expires = now.AddSeconds(120) };
        }
    }

    private static string ResolveCloudflare(string host)
    {
        foreach (string ip in new string[] { "1.1.1.1", "1.0.0.1" })
        {
            string answer = QueryDohJson(ip, "cloudflare-dns.com", "/dns-query?name=" + Uri.EscapeDataString(host) + "&type=A");
            if (!String.IsNullOrEmpty(answer)) return answer;
        }
        return null;
    }

    private static string ResolveGoogle(string host)
    {
        foreach (string ip in new string[] { "8.8.8.8", "8.8.4.4" })
        {
            string answer = QueryDohJson(ip, "dns.google", "/resolve?name=" + Uri.EscapeDataString(host) + "&type=A");
            if (!String.IsNullOrEmpty(answer)) return answer;
        }
        return null;
    }

    private static TlsChannel OpenTlsChannel(string ip, int port, string serverName)
    {
        TcpClient tcp = null; NetworkStream network = null;
        try
        {
            // DNS discovery is deliberately completed before the HTTP proxy is enabled.
            tcp = ConnectTcp(ip, port, 3500);
            network = tcp.GetStream();
            network.ReadTimeout = 4500; network.WriteTimeout = 4500;
            SslStream ssl = new SslStream(network, false);
            ssl.AuthenticateAsClient(serverName, null, SslProtocols.Tls12, false);
            return new TlsChannel { Client = tcp, Stream = ssl };
        }
        catch { if (tcp != null) try { tcp.Close(); } catch { } return null; }
    }

    private static string QueryDohJson(string ip, string serverName, string path)
    {
        TlsChannel channel = OpenTlsChannel(ip, 443, serverName);
        if (channel == null) return null;
        try
        {
            string request = "GET " + path + " HTTP/1.1\r\nHost: " + serverName +
                             "\r\nAccept: application/dns-json\r\nAccept-Encoding: identity\r\nConnection: close\r\n\r\n";
            byte[] bytes = Encoding.ASCII.GetBytes(request);
            channel.Stream.Write(bytes, 0, bytes.Length); channel.Stream.Flush();
            MemoryStream memory = new MemoryStream(); byte[] buffer = new byte[2048];
            try { int count; while ((count = channel.Stream.Read(buffer, 0, buffer.Length)) > 0) memory.Write(buffer, 0, count); } catch { }
            string response = Encoding.UTF8.GetString(memory.ToArray());
            int split = response.IndexOf("\r\n\r\n", StringComparison.Ordinal);
            if (split < 0 || !Regex.IsMatch(response.Substring(0, split), "^HTTP/\\d\\.\\d\\s+200\\b", RegexOptions.IgnoreCase)) return null;
            string body = response.Substring(split + 4);
            string headers = response.Substring(0, split);
            if (headers.IndexOf("Transfer-Encoding: chunked", StringComparison.OrdinalIgnoreCase) >= 0) body = DecodeChunked(body);
            MatchCollection matches = Regex.Matches(body, "\"data\"\\s*:\\s*\"(?<ip>[0-9.]+)\"", RegexOptions.IgnoreCase);
            foreach (Match match in matches) if (IsPublicIPv4(match.Groups["ip"].Value)) return match.Groups["ip"].Value;
            return null;
        }
        finally { try { channel.Stream.Close(); } catch { } try { channel.Client.Close(); } catch { } }
    }

    private static string DecodeChunked(string input)
    {
        StringBuilder output = new StringBuilder(); int position = 0;
        while (position < input.Length)
        {
            int lineEnd = input.IndexOf("\r\n", position, StringComparison.Ordinal);
            if (lineEnd < 0) break;
            string lengthText = input.Substring(position, lineEnd - position).Split(';')[0].Trim();
            int length;
            if (!Int32.TryParse(lengthText, System.Globalization.NumberStyles.HexNumber, null, out length) || length <= 0) break;
            position = lineEnd + 2;
            if (position + length > input.Length) break;
            output.Append(input.Substring(position, length)); position += length + 2;
        }
        return output.ToString();
    }

    private static string ResolveQuad9(string host)
    {
        foreach (string ip in new string[] { "9.9.9.9", "149.112.112.112" })
        {
            TlsChannel channel = OpenTlsChannel(ip, 853, "dns.quad9.net");
            if (channel == null) continue;
            try
            {
                byte[] query = BuildDnsQuery(host);
                byte[] frame = new byte[query.Length + 2];
                frame[0] = (byte)((query.Length >> 8) & 0xff); frame[1] = (byte)(query.Length & 0xff);
                Buffer.BlockCopy(query, 0, frame, 2, query.Length);
                channel.Stream.Write(frame, 0, frame.Length); channel.Stream.Flush();
                byte[] prefix = ReadExact(channel.Stream, 2);
                int length = (prefix[0] << 8) | prefix[1];
                if (length < 12 || length > 4096) continue;
                string answer = ParseDnsA(ReadExact(channel.Stream, length));
                if (!String.IsNullOrEmpty(answer)) return answer;
            }
            catch { }
            finally { try { channel.Stream.Close(); } catch { } try { channel.Client.Close(); } catch { } }
        }
        return null;
    }

    private static byte[] BuildDnsQuery(string host)
    {
        byte[] id = Guid.NewGuid().ToByteArray(); MemoryStream memory = new MemoryStream();
        memory.WriteByte(id[0]); memory.WriteByte(id[1]); memory.WriteByte(0x01); memory.WriteByte(0x00);
        memory.WriteByte(0x00); memory.WriteByte(0x01); memory.WriteByte(0x00); memory.WriteByte(0x00);
        memory.WriteByte(0x00); memory.WriteByte(0x00); memory.WriteByte(0x00); memory.WriteByte(0x00);
        foreach (string label in host.TrimEnd('.').Split('.'))
        {
            byte[] bytes = Encoding.ASCII.GetBytes(label);
            if (bytes.Length == 0 || bytes.Length > 63) throw new ArgumentException("Invalid DNS label");
            memory.WriteByte((byte)bytes.Length); memory.Write(bytes, 0, bytes.Length);
        }
        memory.WriteByte(0); memory.WriteByte(0); memory.WriteByte(1); memory.WriteByte(0); memory.WriteByte(1);
        return memory.ToArray();
    }

    private static string ParseDnsA(byte[] message)
    {
        if (message == null || message.Length < 12) return null;
        int questions = (message[4] << 8) | message[5], answers = (message[6] << 8) | message[7], offset = 12;
        for (int i = 0; i < questions; i++)
        {
            offset = SkipDnsName(message, offset);
            if (offset < 0 || offset + 4 > message.Length) return null;
            offset += 4;
        }
        for (int i = 0; i < answers; i++)
        {
            offset = SkipDnsName(message, offset);
            if (offset < 0 || offset + 10 > message.Length) return null;
            int type = (message[offset] << 8) | message[offset + 1];
            int klass = (message[offset + 2] << 8) | message[offset + 3];
            int dataLength = (message[offset + 8] << 8) | message[offset + 9];
            offset += 10;
            if (offset + dataLength > message.Length) return null;
            if (type == 1 && klass == 1 && dataLength == 4)
            {
                byte[] bytes = new byte[4]; Buffer.BlockCopy(message, offset, bytes, 0, 4);
                string ip = new IPAddress(bytes).ToString();
                if (IsPublicIPv4(ip)) return ip;
            }
            offset += dataLength;
        }
        return null;
    }

    private static int SkipDnsName(byte[] message, int offset)
    {
        while (offset < message.Length)
        {
            int length = message[offset] & 0xff;
            if ((length & 0xc0) == 0xc0) return offset + 2 <= message.Length ? offset + 2 : -1;
            offset++;
            if (length == 0) return offset;
            if (length > 63 || offset + length > message.Length) return -1;
            offset += length;
        }
        return -1;
    }

    private static byte[] ReadExact(Stream stream, int length)
    {
        byte[] result = new byte[length]; int offset = 0;
        while (offset < length)
        {
            int count = stream.Read(result, offset, length - offset);
            if (count <= 0) throw new EndOfStreamException();
            offset += count;
        }
        return result;
    }

    private static bool IsPublicIPv4(string value)
    {
        IPAddress parsed;
        if (!IPAddress.TryParse(value, out parsed) || parsed.AddressFamily != AddressFamily.InterNetwork) return false;
        byte[] b = parsed.GetAddressBytes();
        if (b[0] == 0 || b[0] == 10 || b[0] == 127 || b[0] >= 224) return false;
        if (b[0] == 169 && b[1] == 254) return false;
        if (b[0] == 172 && b[1] >= 16 && b[1] <= 31) return false;
        if (b[0] == 192 && b[1] == 168) return false;
        if (b[0] == 100 && b[1] >= 64 && b[1] <= 127) return false;
        if (b[0] == 198 && (b[1] == 18 || b[1] == 19)) return false;
        return true;
    }

    private static string ReadHeader(Stream stream, int maxBytes)
    {
        MemoryStream memory = new MemoryStream(); int state = 0;
        while (memory.Length < maxBytes)
        {
            int value = stream.ReadByte();
            if (value < 0) break;
            memory.WriteByte((byte)value);
            if (state == 0 && value == 13) state = 1;
            else if (state == 1 && value == 10) state = 2;
            else if (state == 2 && value == 13) state = 3;
            else if (state == 3 && value == 10) return Encoding.ASCII.GetString(memory.ToArray());
            else state = (value == 13) ? 1 : 0;
        }
        return Encoding.ASCII.GetString(memory.ToArray());
    }

    private static void WriteHttpError(NetworkStream stream, int status, string message)
    {
        string text = "HTTP/1.1 " + status + " Error\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: " +
                      Encoding.UTF8.GetByteCount(message) + "\r\n\r\n" + message;
        byte[] bytes = Encoding.UTF8.GetBytes(text); stream.Write(bytes, 0, bytes.Length); stream.Flush();
    }

    private static void Relay(TcpClient local, TcpClient upstream)
    {
        NetworkStream a = local.GetStream(), b = upstream.GetStream();
        Task first = Task.Factory.StartNew(delegate { try { CopySmallBuffer(a, b); } catch { } });
        Task second = Task.Factory.StartNew(delegate { try { CopySmallBuffer(b, a); } catch { } });
        Task.WaitAny(first, second);
        try { local.Close(); } catch { }
        try { upstream.Close(); } catch { }
    }

    private static void CopySmallBuffer(Stream source, Stream destination)
    {
        byte[] buffer = new byte[32768];
        int count;
        while ((count = source.Read(buffer, 0, buffer.Length)) > 0)
        {
            destination.Write(buffer, 0, count);
            destination.Flush();
        }
    }

    private static void Log(string value)
    {
        if (String.IsNullOrEmpty(_logPath)) return;
        try
        {
            lock (LogLock)
            {
                if (File.Exists(_logPath) && new FileInfo(_logPath).Length > 1048576)
                {
                    string second = _logPath + ".2", first = _logPath + ".1";
                    if (File.Exists(second)) File.Delete(second);
                    if (File.Exists(first)) File.Move(first, second);
                    File.Move(_logPath, first);
                }
                File.AppendAllText(_logPath, DateTime.UtcNow.ToString("o") + " " + value + Environment.NewLine, new UTF8Encoding(false));
            }
        }
        catch { }
    }
}

'@

function Install-BridgeType {
  if (-not ('LEDERGAccelerationBridge' -as [type])) { Add-Type -TypeDefinition $BridgeSource -Language CSharp -ErrorAction Stop }
}
function Get-OriginalRegistryValue {
  param([string]$KeyPath,[string]$Name)
  $key=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($KeyPath,$false)
  try {
    $exists=$false; $value=$null; $kind='String'
    if($key){$exists=$key.GetValueNames() -contains $Name;if($exists){$value=$key.GetValue($Name);$kind=$key.GetValueKind($Name).ToString()}}
    return [ordered]@{exists=$exists;value=$value;kind=$kind}
  } finally {if($key){$key.Close()}}
}
function Get-OriginalInternetSettings {
  $snapshot=[ordered]@{}
  foreach($name in @('AutoConfigURL','AutoDetect','ProxyEnable')){
    $entry=Get-OriginalRegistryValue -KeyPath $InternetSettingsPath -Name $name
    if($name -eq 'AutoConfigURL' -and $entry.exists -and ([string]$entry.value -match 'LEDERG[\\/]NET-(RU|ACCELERATION)')){$entry=[ordered]@{exists=$false;value=$null;kind='String'}}
    $snapshot[$name]=$entry
  }
  return $snapshot
}
function Get-OriginalRunValue {
  $entry=Get-OriginalRegistryValue -KeyPath $RunKeyPath -Name $RunValueName
  if($entry.exists -and ([string]$entry.value -match 'LEDERG-NET-ACCELERATION\.ps1')){return [ordered]@{exists=$false;value=$null;kind='String'}}
  return $entry
}
function Get-SavedOriginal {
  if(Test-Path -LiteralPath $StatePath){try{$saved=Get-Content -LiteralPath $StatePath -Raw|ConvertFrom-Json;if($saved.originalInternet -and $saved.originalRun){return $saved}}catch{}}
  return [pscustomobject]@{originalInternet=(Get-OriginalInternetSettings);originalRun=(Get-OriginalRunValue);servicePid=$null}
}
function Restore-RegistrySnapshot {
  param([string]$KeyPath,$Snapshot)
  $key=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($KeyPath)
  try {
    foreach($property in $Snapshot.PSObject.Properties){
      $entry=$property.Value
      if($entry.exists){$kind=[Microsoft.Win32.RegistryValueKind]$entry.kind;$key.SetValue($property.Name,$entry.value,$kind)}
      else{$key.DeleteValue($property.Name,$false)}
    }
    $key.Flush()
  } finally {$key.Close()}
}
function Test-TcpPort {
  param([string]$HostName,[int]$Port,[int]$TimeoutMs=1800)
  $client=New-Object System.Net.Sockets.TcpClient;$result=$null
  try{$result=$client.BeginConnect($HostName,$Port,$null,$null);if(-not $result.AsyncWaitHandle.WaitOne($TimeoutMs)){return $false};$client.EndConnect($result);return $true}
  catch{return $false}
  finally{if($result){try{$result.AsyncWaitHandle.Close()}catch{}};$client.Close()}
}
function Test-Portal {
  param([switch]$UseLocalBridge)
  $request=[System.Net.HttpWebRequest]::Create('https://lederg-net.cc.cd/')
  $request.Method='GET';$request.Timeout=9000;$request.ReadWriteTimeout=9000;$request.AllowAutoRedirect=$true;$request.KeepAlive=$false
  if($UseLocalBridge){$request.Proxy=New-Object System.Net.WebProxy(('http://' + $LocalProxyAddress + ':' + $LocalProxyPort))}else{$request.Proxy=$null}
  try{$response=$request.GetResponse();try{return ([int]$response.StatusCode -ge 200 -and [int]$response.StatusCode -lt 500)}finally{$response.Close()}}
  catch{return $false}
}
function Get-ExistingBridgeProcessId {
  $connection = $null
  try {
    if (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue) {
      $connection = Get-NetTCPConnection -LocalPort $LocalProxyPort -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -eq $LocalProxyAddress } | Select-Object -First 1
    }
    if (-not $connection) {
      $line = netstat.exe -ano -p tcp 2>$null | Select-String (':' + $LocalProxyPort + '\\s+.*LISTENING')
      if ($line) {
        $parts = ($line.Line.Trim() -split '\\s+')
        if ($parts.Length -ge 5) { $pidValue = [int]$parts[-1] }
      }
    } else {
      $pidValue = [int]$connection.OwningProcess
    }
    if (-not $pidValue) { return $null }
    $processInfo = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + $pidValue) -ErrorAction SilentlyContinue
    if ($processInfo -and $processInfo.CommandLine -and
        $processInfo.CommandLine.Contains($ScriptPath) -and
        $processInfo.CommandLine.Contains('-Service')) {
      return $pidValue
    }
    throw ((T 'bridgePortBusy') -f $LocalProxyPort)
  } catch {
    if ($_.Exception.Message -eq ((T 'bridgePortBusy') -f $LocalProxyPort)) { throw }
    return $null
  }
}

function Start-LocalBridge {
  param([string]$PreferredResolver)
  $existingPid = Get-ExistingBridgeProcessId
  if ($existingPid) { return [pscustomobject]@{pid=$existingPid;alreadyRunning=$true} }
  $powerShell=Join-Path $PSHOME 'powershell.exe'
  if(-not (Test-Path -LiteralPath $powerShell)){$powerShell='powershell.exe'}
  $arguments='-NoLogo -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $ScriptPath + '" -Service -Resolver ' + $PreferredResolver + ' -Language ' + $Language + ' -LogPath "' + $LogPath + '"'
  $process=Start-Process -FilePath $powerShell -ArgumentList $arguments -WindowStyle Hidden -PassThru -RedirectStandardOutput $ServiceOutPath -RedirectStandardError $ServiceErrPath
  $deadline=(Get-Date).AddSeconds(12)
  while((Get-Date) -lt $deadline){
    if(Test-TcpPort -HostName $LocalProxyAddress -Port $LocalProxyPort -TimeoutMs 300){return [pscustomobject]@{pid=$process.Id;alreadyRunning=$false}}
    Start-Sleep -Milliseconds 250
    if($process.HasExited){break}
  }
  $details='';if(Test-Path -LiteralPath $ServiceErrPath){$details=(Get-Content -LiteralPath $ServiceErrPath -Tail 8 -ErrorAction SilentlyContinue)-join ' '}
  throw ((T 'bridgeFailed') -f $(if($details){$details}else{'—'}))
}
function Register-BridgeStartup {
  param([string]$PreferredResolver)
  $key=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($RunKeyPath)
  try{
    $command='"' + (Join-Path $PSHOME 'powershell.exe') + '" -NoLogo -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $ScriptPath + '" -Service -Resolver ' + $PreferredResolver + ' -Language ' + $Language + ' -LogPath "' + $LogPath + '"'
    $key.SetValue($RunValueName,$command,[Microsoft.Win32.RegistryValueKind]::String);$key.Flush()
  }finally{$key.Close()}
}
function Enable-Acceleration {
  New-Item -ItemType Directory -Path $Root -Force|Out-Null
  $original=Get-SavedOriginal
  Install-BridgeType
  Write-Status (T 'dnsTitle') Cyan
  Write-Status (T 'dnsAuto')
  $Resolver=[LEDERGAccelerationBridge]::SelectResolver('lederg-net.cc.cd',$LogPath)
  if($Resolver -eq 'Unavailable') {
    throw 'Google DNS and all backup resolvers are unreachable. HTTP proxy was not started.'
  }
  Write-Status ((T 'resolverOk')+': '+$Resolver) Green

  Write-Status (T 'checking') Cyan
  $proxyStatus=[LEDERGAccelerationBridge]::CheckProxy()
  if($proxyStatus -eq 'AUTH_REQUIRED'){throw (T 'proxyAuth')}
  if($proxyStatus -ne 'ONLINE'){throw (T 'proxyFail')}
  Write-Status ((T 'proxy')+': '+(T 'proxyOnline')) Green

  Stop-LocalBridge
  Write-Status (T 'starting') Cyan
  $bridge=Start-LocalBridge -PreferredResolver $Resolver
  $bridgeReady=Test-TcpPort -HostName $LocalProxyAddress -Port $LocalProxyPort -TimeoutMs 600
  $pac=@"
function FindProxyForURL(url, host) {
  host = String(host || "").toLowerCase();
  var led = host === "lederg-net.cc.cd" ||
            host === "ledmail.cc.cd" ||
            host === "lederg-core.lederg.workers.dev" ||
            (/^lederg-neiro-edge\\.[a-z0-9-]+\\.workers\\.dev$/).test(host);
  if (led) {
    return "PROXY 127.0.0.1:39181; PROXY 176.111.37.5:39811";
  }
  return "DIRECT";
}
"@
  Save-Utf8 -Path $PacPath -Content $pac
  $state=[ordered]@{
    version=4;originalInternet=$original.originalInternet;originalRun=$original.originalRun
    checkedAt=(Get-Date).ToUniversalTime().ToString('o');resolver=$Resolver;resolverSelected=$Resolver
    upstreamProxy=($ProxyAddress+':'+$ProxyPort);localProxy=($LocalProxyAddress+':'+$LocalProxyPort)
    servicePid=$bridge.pid;proxyTcpReachable=$true;proxyNoAuthVerified=$true;localBridgeReady=[bool]$bridgeReady;pacPath=$PacPath
  }
  Save-Utf8 -Path $StatePath -Content ($state|ConvertTo-Json -Depth 10)
  $key=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($InternetSettingsPath)
  try{$key.SetValue('AutoConfigURL',([System.Uri]$PacPath).AbsoluteUri,[Microsoft.Win32.RegistryValueKind]::String);$key.SetValue('AutoDetect',0,[Microsoft.Win32.RegistryValueKind]::DWord);$key.SetValue('ProxyEnable',0,[Microsoft.Win32.RegistryValueKind]::DWord);$key.Flush()}finally{$key.Close()}
  Register-BridgeStartup -PreferredResolver 'Auto'
  Write-Status (T 'connected') Green
  if($bridgeReady){Write-Status (T 'configured') Green}else{Write-Status (T 'bridgeNotReady') Yellow}
  Write-Status (T 'scope') Green;Write-Status (T 'other');Write-Status (T 'resource')
  Write-Status ((T 'resolverChoice')+': '+$Resolver);Write-Status ((T 'saved')+': '+$LogPath)
}
function Stop-LocalBridge {
  $saved=$null
  if(Test-Path -LiteralPath $StatePath){try{$saved=Get-Content -LiteralPath $StatePath -Raw|ConvertFrom-Json}catch{}}
  if($saved -and $saved.servicePid){
    try{$processInfo=Get-CimInstance Win32_Process -Filter ('ProcessId = '+[int]$saved.servicePid) -ErrorAction Stop
      if($processInfo -and $processInfo.CommandLine -and $processInfo.CommandLine.Contains($ScriptPath) -and $processInfo.CommandLine.Contains('-Service')){Stop-Process -Id ([int]$saved.servicePid) -Force -ErrorAction SilentlyContinue}
    }catch{}
  }
}
function Disable-Acceleration {
  $saved=$null
  if(Test-Path -LiteralPath $StatePath){try{$saved=Get-Content -LiteralPath $StatePath -Raw|ConvertFrom-Json}catch{}}
  Stop-LocalBridge
  if($saved -and $saved.originalInternet){Restore-RegistrySnapshot -KeyPath $InternetSettingsPath -Snapshot $saved.originalInternet}
  else{$key=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($InternetSettingsPath);try{$current=[string]$key.GetValue('AutoConfigURL','');if($current -match 'LEDERG[\\/]NET-ACCELERATION'){$key.DeleteValue('AutoConfigURL',$false)}}finally{$key.Close()}}
  if($saved -and $saved.originalRun){
    $snapshot=[pscustomobject]@{$RunValueName=$saved.originalRun}
    Restore-RegistrySnapshot -KeyPath $RunKeyPath -Snapshot $snapshot
  }else{$runKey=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($RunKeyPath);try{$runKey.DeleteValue($RunValueName,$false)}finally{$runKey.Close()}}
  if(Test-Path -LiteralPath $StatePath){Remove-Item -LiteralPath $StatePath -Force}
  Write-Status (T 'disabled') Green
}

if($Service){
  try{
    New-Item -ItemType Directory -Path $Root -Force|Out-Null
    Install-BridgeType
    if($Resolver -eq 'Auto'){$Resolver=[LEDERGAccelerationBridge]::SelectResolver('lederg-net.cc.cd',$LogPath)}
    if($Resolver -eq 'Unavailable'){throw 'No DNS resolver is available; local proxy bridge will not start.'}
    [LEDERGAccelerationBridge]::Run($LocalProxyPort,$Resolver,$LogPath)
  }
  catch{Write-Status ((T 'error')+': '+$_.Exception.Message) Red;exit 1}
  exit 0
}

New-Item -ItemType Directory -Path $Root -Force|Out-Null
if($Action -eq 'menu'){
  Clear-Host;Write-Status '================================================' DarkRed;Write-Status (T 'title') Red;Write-Status '================================================' DarkRed
  Write-Status '';Write-Status (T 'menu') Cyan
  Write-Host ('1. '+(T 'enable'));Write-Host ('2. '+(T 'disable'));Write-Host ('3. '+(T 'exit'))
  $choice=Read-Host (T 'choose')
  if($choice -eq '1'){$Action='on'}elseif($choice -eq '2'){$Action='off'}else{exit 0}
}
try{
  if($Action -eq 'off'){Disable-Acceleration;[void](Read-Host (T 'press'));exit 0}
  Write-Status '';Enable-Acceleration
  [void](Read-Host (T 'press'));exit 0
}catch{Write-Status ((T 'error')+': '+$_.Exception.Message) Red;[void](Read-Host (T 'press'));exit 1}
