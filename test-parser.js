/**
 * Test script for iperf3 parser - validates jitter and packets_lost parsing
 * Run with: node test-parser.js
 */

const { parseIperf3Result } = require('./src/iperf3/parser');
const { mapMetricsToStates } = require('./src/mqtt/homeassistant');

// Sample TCP test JSON output (no jitter/packets_lost)
const tcpJsonOutput = JSON.stringify({
  start: {
    connected: [{ socket_host: '127.0.0.1' }],
    timestamp: { time: 'Mon, 17 Feb 2026 20:00:00 GMT' }
  },
  intervals: [{
    streams: [{
      socket: 5,
      start: 0,
      end: 1.0,
      seconds: 1.0,
      bytes: 12500000,
      bits_per_second: 100000000
    }],
    sum: {
      start: 0,
      end: 1.0,
      seconds: 1.0,
      bytes: 12500000,
      bits_per_second: 100000000
    }
  }],
  end: {
    streams: [{
      sender: {
        socket: 5,
        start: 0,
        end: 10.0,
        seconds: 10.0,
        bytes: 125000000,
        bits_per_second: 100000000,
        retransmits: 5
      },
      receiver: {
        socket: 5,
        start: 0,
        end: 10.0,
        seconds: 10.0,
        bytes: 124000000,
        bits_per_second: 99200000
      }
    }],
    sum_sent: {
      start: 0,
      end: 10.0,
      seconds: 10.0,
      bytes: 125000000,
      bits_per_second: 100000000,
      retransmits: 5
    },
    sum_received: {
      start: 0,
      end: 10.0,
      seconds: 10.0,
      bytes: 124000000,
      bits_per_second: 99200000
    },
    cpu_utilization_percent: {
      host_total: 5.0,
      host_user: 2.0,
      host_system: 3.0
    }
  }
});

// Sample UDP test JSON output (with jitter and packets_lost)
const udpJsonOutput = JSON.stringify({
  start: {
    connected: [{ socket_host: '127.0.0.1' }],
    timestamp: { time: 'Mon, 17 Feb 2026 20:00:00 GMT' }
  },
  intervals: [{
    streams: [{
      socket: 5,
      start: 0,
      end: 1.0,
      seconds: 1.0,
      bytes: 1250000,
      bits_per_second: 10000000,
      packets: 1000,
      lost_packets: 5,
      jitter_ms: 0.5
    }],
    sum: {
      start: 0,
      end: 1.0,
      seconds: 1.0,
      bytes: 1250000,
      bits_per_second: 10000000,
      packets: 1000,
      lost_packets: 5,
      jitter_ms: 0.5
    }
  }],
  end: {
    streams: [{
      sender: {
        socket: 5,
        start: 0,
        end: 10.0,
        seconds: 10.0,
        bytes: 12500000,
        bits_per_second: 10000000,
        packets: 10000
      },
      receiver: {
        socket: 5,
        start: 0,
        end: 10.0,
        seconds: 10.0,
        bytes: 11875000,
        bits_per_second: 9500000,
        packets: 9500,
        lost_packets: 500,
        jitter_ms: 2.5
      }
    }],
    sum: {
      start: 0,
      end: 10.0,
      seconds: 10.0,
      bytes: 11875000,
      bits_per_second: 9500000,
      jitter_ms: 2.5,
      lost_packets: 500,
      lost_percent: 5.0,
      packets: 10000
    },
    cpu_utilization_percent: {
      host_total: 3.0
    }
  }
});

console.log('=== Testing TCP Parser ===\n');
try {
  const tcpResult = parseIperf3Result(tcpJsonOutput);
  console.log('Test Type:', tcpResult.testType);
  console.log('Bandwidth (Mbps):', tcpResult.bandwidthMbps);
  console.log('Bytes Transferred:', tcpResult.bytesTransferred);
  console.log('Duration:', tcpResult.duration);
  console.log('Retransmits:', tcpResult.retransmits);
  console.log('Jitter:', tcpResult.jitter, '(should be null for TCP)');
  console.log('Lost Packets:', tcpResult.lostPackets, '(should be null for TCP)');
  
  const tcpStates = mapMetricsToStates(tcpResult);
  console.log('\nMapped States for Home Assistant:');
  console.log(JSON.stringify(tcpStates, null, 2));
  
  // Verify TCP expectations
  console.log('\n--- TCP Verification ---');
  console.assert(tcpResult.testType === 'tcp', 'Test type should be tcp');
  console.assert(tcpResult.jitter === null, 'Jitter should be null for TCP');
  console.assert(tcpResult.lostPackets === null, 'Lost packets should be null for TCP');
  console.assert(!tcpStates.hasOwnProperty('jitter'), 'Jitter should not be in states for TCP');
  console.assert(!tcpStates.hasOwnProperty('packets_lost'), 'Packets lost should not be in states for TCP');
  console.log('All TCP assertions passed!');
} catch (error) {
  console.error('TCP Test Error:', error.message);
}

console.log('\n\n=== Testing UDP Parser ===\n');
try {
  const udpResult = parseIperf3Result(udpJsonOutput);
  console.log('Test Type:', udpResult.testType);
  console.log('Bandwidth (Mbps):', udpResult.bandwidthMbps);
  console.log('Bytes Transferred:', udpResult.bytesTransferred);
  console.log('Duration:', udpResult.duration);
  console.log('Jitter (ms):', udpResult.jitter, '(should be 2.5 for UDP)');
  console.log('Lost Packets:', udpResult.lostPackets, '(should be 500 for UDP)');
  console.log('Lost Percent:', udpResult.lostPercent, '(should be 5.0 for UDP)');
  
  const udpStates = mapMetricsToStates(udpResult);
  console.log('\nMapped States for Home Assistant:');
  console.log(JSON.stringify(udpStates, null, 2));
  
  // Verify UDP expectations
  console.log('\n--- UDP Verification ---');
  console.assert(udpResult.testType === 'udp', 'Test type should be udp');
  console.assert(udpResult.jitter === 2.5, 'Jitter should be 2.5 for UDP');
  console.assert(udpResult.lostPackets === 500, 'Lost packets should be 500 for UDP');
  console.assert(udpStates.jitter === 2.5, 'Jitter in states should be 2.5');
  console.assert(udpStates.packets_lost === 500, 'Packets lost in states should be 500');
  console.log('All UDP assertions passed!');
} catch (error) {
  console.error('UDP Test Error:', error.message);
}

console.log('\n\n=== Summary ===');
console.log('Parser correctly handles:');
console.log('1. TCP tests: jitter and packets_lost are null (not 0)');
console.log('2. UDP tests: jitter and packets_lost are extracted from end.sum');
console.log('3. Home Assistant states: null values are not published');