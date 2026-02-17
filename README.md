# localspeed

A tool that periodically (via environment variable and default) checks the speed of the connectivity to an iperf3 compatible server. The tool should spawn iperf3 with the correct command line to connect to the server, parse the output of the test and report this to a Home Assistant instance via MQTT 'auto detect' style sensors. 


