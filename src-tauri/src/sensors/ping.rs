// ===== DEPENDENCIES / IMPORTS =====
use crate::sensors::types::{SensorAvailability, SensorReading, SensorSource};
use crate::storage::settings::PingMode;
use std::net::{Ipv4Addr, ToSocketAddrs};
use std::time::{Duration, Instant};

// ===== CONFIGURATION =====
const ICMP_TIMEOUT_MS: u32 = 2500;
const HTTP_TIMEOUT_MS: u64 = 3000;
const TCP_TIMEOUT_MS: u64 = 2500;
const HTTP_PROBE_URL: &str = "http://cp.cloudflare.com/generate_204";

// ===== HELPERS =====
pub fn extract_ping_host(target: &str) -> String {
    let trimmed = target.trim();
    if let Some((host, port_str)) = trimmed.rsplit_once(':') {
        if !host.is_empty() && port_str.parse::<u16>().is_ok() {
            return host.trim_matches(['[', ']']).to_string();
        }
    }
    trimmed.to_string()
}

fn resolve_ipv4(host: &str) -> Result<Ipv4Addr, String> {
    if let Ok(ip) = host.parse::<Ipv4Addr>() {
        return Ok(ip);
    }
    (host, 80)
        .to_socket_addrs()
        .map_err(|e| format!("DNS resolve failed: {e}"))?
        .find_map(|addr| match addr {
            std::net::SocketAddr::V4(v4) => Some(*v4.ip()),
            _ => None,
        })
        .ok_or_else(|| "No IPv4 address resolved".into())
}

// ===== CORE LOGIC =====
/// Executes a ping probe using the selected strategy so latency stays available
/// on direct links, TUN VPNs, and Proxifier/SOCKS5 proxy setups.
pub fn run_ping_probe(mode: PingMode, target: &str) -> SensorReading<f64> {
    let host = extract_ping_host(target);
    let result = match mode {
        PingMode::Auto => icmp_ping(&host, ICMP_TIMEOUT_MS)
            .or_else(|_| http_proxy_ping(HTTP_PROBE_URL, HTTP_TIMEOUT_MS)),
        PingMode::Icmp => icmp_ping(&host, ICMP_TIMEOUT_MS),
        PingMode::HttpProxy => http_proxy_ping(HTTP_PROBE_URL, HTTP_TIMEOUT_MS),
        PingMode::Tcp => tcp_ping(target, TCP_TIMEOUT_MS),
    };

    match result {
        Ok(ms) => SensorReading::ok(ms.max(0.1), "ms", SensorSource::Win32Api),
        Err(err) => SensorReading::missing(
            "ms",
            SensorAvailability::TemporarilyFailed,
            SensorSource::Win32Api,
            Some(err),
        ),
    }
}

/// Native Win32 ICMP Echo (`IcmpSendEcho`) — works without admin rights and bypasses
/// Proxifier TCP/Winsock hooking on direct connections and TUN-based VPNs.
#[cfg(windows)]
pub fn icmp_ping(host: &str, timeout_ms: u32) -> Result<f64, String> {
    use windows::Win32::NetworkManagement::IpHelper::{
        IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho, ICMP_ECHO_REPLY,
    };

    let ip = resolve_ipv4(host)?;
    // Windows expects IPv4 address in network byte order stored inside a u32.
    let dest_addr = u32::from_ne_bytes(ip.octets());
    let send_data = b"NF";
    let mut reply_buf = vec![0u8; std::mem::size_of::<ICMP_ECHO_REPLY>() + send_data.len() + 32];

    unsafe {
        let handle = IcmpCreateFile().map_err(|e| format!("IcmpCreateFile failed: {e}"))?;
        let count = IcmpSendEcho(
            handle,
            dest_addr,
            send_data.as_ptr() as *const _,
            send_data.len() as u16,
            None,
            reply_buf.as_mut_ptr() as *mut _,
            reply_buf.len() as u32,
            timeout_ms,
        );
        let _ = IcmpCloseHandle(handle);

        if count == 0 {
            return Err("ICMP echo timed out".into());
        }
        let reply = &*(reply_buf.as_ptr() as *const ICMP_ECHO_REPLY);
        if reply.Status != 0 {
            return Err(format!("ICMP status {}", reply.Status));
        }
        Ok(reply.RoundTripTime as f64)
    }
}

#[cfg(not(windows))]
pub fn icmp_ping(_host: &str, _timeout_ms: u32) -> Result<f64, String> {
    Err("ICMP ping not implemented on this platform".into())
}

/// End-to-end HTTP HEAD RTT probe — measures real latency through Proxifier/HTTP proxies.
pub fn http_proxy_ping(url: &str, timeout_ms: u64) -> Result<f64, String> {
    let agent = ureq::AgentBuilder::new()
        .timeout(Duration::from_millis(timeout_ms))
        .redirects(0)
        .build();
    let start = Instant::now();
    let resp = agent.head(url).call();
    let elapsed_ms = start.elapsed().as_secs_f64() * 1000.0;
    match resp {
        Ok(_) | Err(ureq::Error::Status(_, _)) => Ok(elapsed_ms),
        Err(e) => Err(format!("HTTP probe failed: {e}")),
    }
}

pub fn tcp_ping(target: &str, timeout_ms: u64) -> Result<f64, String> {
    let addr = target
        .to_socket_addrs()
        .map_err(|e| format!("Invalid TCP target: {e}"))?
        .next()
        .ok_or_else(|| "Target resolved to no address".to_string())?;
    let start = Instant::now();
    std::net::TcpStream::connect_timeout(&addr, Duration::from_millis(timeout_ms))
        .map_err(|e| format!("TCP connect failed: {e}"))?;
    Ok(start.elapsed().as_secs_f64() * 1000.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_host_from_target_with_or_without_port() {
        assert_eq!(extract_ping_host("1.1.1.1:443"), "1.1.1.1");
        assert_eq!(extract_ping_host("8.8.8.8"), "8.8.8.8");
        assert_eq!(extract_ping_host("dns.google:443"), "dns.google");
    }

    #[cfg(windows)]
    #[test]
    fn native_icmp_ping_succeeds_against_loopback() {
        let rtt = icmp_ping("127.0.0.1", 1000).expect("loopback icmp");
        assert!((0.0..1000.0).contains(&rtt));
    }
}
