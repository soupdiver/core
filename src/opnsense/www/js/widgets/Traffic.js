/*
 * Copyright (C) 2024 Deciso B.V.
 * All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice,
 *    this list of conditions and the following disclaimer.
 *
 * 2. Redistributions in binary form must reproduce the above copyright
 *    notice, this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 *
 * THIS SOFTWARE IS PROVIDED ``AS IS'' AND ANY EXPRESS OR IMPLIED WARRANTIES,
 * INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY
 * AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
 * AUTHOR BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY,
 * OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
 * SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
 * INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
 * CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
 * ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
 * POSSIBILITY OF SUCH DAMAGE.
 */

export default class Traffic extends BaseWidget {
    constructor(config) {
        super(config);

        this.charts = {
            trafficIn: null,
            trafficOut: null
        };
        this.initialized = null;
        this.datasets = {inbytes: [], outbytes: []};
        this.configurable = true;
        this.configChanged = false;
        this.unit = 'auto';
    }

    _set_alpha(color, opacity) {
        const op = Math.round(Math.min(Math.max(opacity || 1, 0), 1) * 255);
        return color + op.toString(16).toUpperCase();
    }

    _unitLabel() {
        const labels = {
            kbit: 'Kbit/s', mbit: 'Mbit/s', gbit: 'Gbit/s',
            kbyte: 'KByte/s', mbyte: 'MByte/s', gbyte: 'GByte/s'
        };
        return labels[this.unit] ?? '';
    }

    // scales a raw bits/s value down to the currently selected fixed unit,
    // widening precision when it lands below 1 (e.g. ~1 MByte/s pinned to
    // GByte/s) instead of always rounding it down to 0
    _scaledValue(value, decimals = 2) {
        const divisors = {
            kbit: 1e3, mbit: 1e6, gbit: 1e9,
            kbyte: 8e3, mbyte: 8e6, gbyte: 8e9
        };
        const scaled = value / divisors[this.unit];
        if (scaled < 1) {
            decimals = Math.min(6, decimals - Math.floor(Math.log10(scaled)));
        }
        return scaled.toFixed(decimals);
    }

    // bare number for a fixed unit, used on the axis once it carries its own title
    _formatValue(value, decimals = 2) {
        value = Number(value);
        if (isNaN(value) || value <= 0) {
            return "";
        }

        return this._scaledValue(value, decimals);
    }

    // value with its unit label attached, used for auto mode (where the
    // label can change from tick to tick) and for tooltips
    _formatUnit(value, decimals = 2) {
        value = Number(value);
        if (isNaN(value) || value <= 0) {
            return "";
        }

        if (this.unit === 'auto') {
            const labels = ['bit/s', 'Kbit/s', 'Mbit/s', 'Gbit/s', 'Tbit/s', 'Pbit/s'];
            const ndx = Math.min(labels.length - 1, Math.max(0, Math.floor(Math.log(value) / Math.log(1000))));
            return `${(value / Math.pow(1000, ndx)).toFixed(decimals)} ${labels[ndx]}`;
        }

        return `${this._scaledValue(value, decimals)} ${this._unitLabel()}`;
    }

    _chartConfig(dataset) {
        return {
            type: 'line',
            data: {
                datasets: dataset
            },
            options: {
                bezierCurve: false,
                maintainAspectRatio: false,
                scaleShowLabels: false,
                tooltipEvents: [],
                pointDot: true,
                scaleShowGridLines: true,
                responsive: true,
                normalized: true,
                elements: {
                    line: {
                        fill: true,
                        cubicInterpolationMode: 'monotone',
                        clip: 0
                    }
                },
                scales: {
                    x: {
                        display: false,
                        time: {
                            tooltipFormat:'HH:mm:ss',
                            unit: 'second',
                            stepSize: 10,
                            minUnit: 'second',
                            displayFormats: {
                                second: 'HH:mm:ss',
                                minute: 'HH:mm:ss'
                            }
                        },
                        type: 'realtime',
                        realtime: {
                            duration: 20000,
                            delay: 2000,
                        },
                    },
                    y: {
                        title: {
                            // auto mode can switch prefixes from tick to tick
                            // (Kbit/Mbit/Gbit), so there's no single label to
                            // pin to the axis there; a fixed unit stays constant,
                            // so show it once here instead of on every tick
                            display: this.unit !== 'auto',
                            text: this._unitLabel()
                        },
                        ticks: {
                            callback: (value, index, values) => {
                                return this.unit === 'auto' ? this._formatUnit(value) : this._formatValue(value);
                            }
                        }
                    }
                },
                hover: {
                    mode: 'nearest',
                    intersect: false
                },
                plugins: {
                    legend: {
                        display: false
                    },
                    tooltip: {
                        mode: 'nearest',
                        intersect: false,
                        callbacks: {
                            label: (context) => {
                                return context.dataset.label + ": " + this._formatUnit(context.dataset.data[context.dataIndex].y).toString();
                            }
                        }
                      },
                    streaming: {
                        frameRate: 30,
                        ttl: 30000
                    },
                    colorschemes: {
                        scheme: 'tableau.Classic10'
                    }
                }
            },
        };
    }

    async _initialize(data) {
        const config = await this.getWidgetConfig();
        this.unit = config.unit;
        this.datasets = {inbytes: [], outbytes: []};
        for (const dir of ['inbytes', 'outbytes']) {
            let colors = Chart.colorschemes.tableau.Classic10;
            let i = 0;
            Object.keys(data.interfaces).forEach((intf) => {
                let idx = i % colors.length;
                i++;
                this.datasets[dir].push({
                    label: data.interfaces[intf].name,
                    hidden: !config.interfaces.includes(intf),
                    borderColor: colors[idx],
                    backgroundColor: this._set_alpha(colors[idx], 0.5),
                    pointHoverBackgroundColor: colors[idx],
                    pointHoverBorderColor: colors[idx],
                    pointBackgroundColor: colors[idx],
                    pointBorderColor: colors[idx],
                    pointRadius: 0,
                    intf: intf,
                    last_time: data.time,
                    src_field: dir,
                    data: [],
                });
            });
        }

        this.charts.trafficIn = new Chart($('#traffic-in')[0].getContext('2d'), this._chartConfig(this.datasets.inbytes));
        this.charts.trafficOut = new Chart($('#traffic-out')[0].getContext('2d'), this._chartConfig(this.datasets.outbytes));
    }

    async _onMessage(event) {
        if (!event) {
            super.closeEventSource();
        }

        const data = JSON.parse(event.data);

        if (!this.initialized) {
            this.initialized = this._initialize(data);
        }
        await this.initialized;

        let config = null;
        if (this.configChanged) {
            config = await this.getWidgetConfig();
        }

        for (let chart of Object.values(this.charts)) {
            Object.keys(data.interfaces).forEach((intf) => {
                chart.config.data.datasets.forEach((dataset) => {
                    if (dataset.intf === intf) {
                        let elapsed_time = data.time - dataset.last_time;
                        if (this.configChanged) {
                            // check hidden status of dataset
                            dataset.hidden = !config.interfaces.includes(intf);
                        }
                        dataset.data.push({
                            x: Date.now(),
                            y: Math.round(((data.interfaces[intf][dataset.src_field]) / elapsed_time) * 8, 0)
                        });
                        dataset.last_time = data.time;
                        return;
                    }
                });
            });
            chart.update('quiet');
        }

        if (this.configChanged) {
            this.configChanged = false;
        }
    }

    getMarkup() {
        return $(`
            <div class="traffic-charts-container">
                <h3>${this.translations.trafficin}</h3>
                <div class="canvas-container-noaspectratio">
                    <canvas id="traffic-in"></canvas>
                </div>
                <h3>${this.translations.trafficout}</h3>
                <div class="canvas-container-noaspectratio">
                    <canvas id="traffic-out"></canvas>
                </div>
            </div>
        `);
    }

    async onMarkupRendered() {
        super.openEventSource(`/api/diagnostics/traffic/stream/${'1'}`, this._onMessage.bind(this));
    }

    async getWidgetOptions() {
        const data = await this.ajaxCall('/api/diagnostics/traffic/interface');

        const interfaces = Object.entries(data.interfaces).map(([key, intf]) => {
            return [key, intf.name]
        });

        return {
            interfaces: {
                id: 'interfaces',
                title: this.translations.interfaces,
                type: 'select_multiple',
                options: interfaces.map(([key,intf]) => {
                    return {
                        value: key,
                        label: intf,
                    };
                }),
                default: interfaces
                    .filter(([key]) => key === 'lan' || key === 'wan')
                    .map(([key]) => (key))
            },
            unit: {
                id: 'unit',
                title: this.translations.unit,
                type: 'select',
                options: [
                    { value: 'auto', label: this.translations.unitauto },
                    { value: 'kbit', label: 'Kbit/s' },
                    { value: 'mbit', label: 'Mbit/s' },
                    { value: 'gbit', label: 'Gbit/s' },
                    { value: 'kbyte', label: 'KByte/s' },
                    { value: 'mbyte', label: 'MByte/s' },
                    { value: 'gbyte', label: 'GByte/s' }
                ],
                default: 'auto'
            }
        };
    }

    async onWidgetOptionsChanged(options) {
        this.unit = options.unit;
        this.configChanged = true;

        for (const chart of Object.values(this.charts)) {
            if (chart === null) {
                continue;
            }
            chart.options.scales.y.title.display = this.unit !== 'auto';
            chart.options.scales.y.title.text = this._unitLabel();
            chart.update('none');
        }
    }

    onWidgetClose() {
        super.onWidgetClose();
        if (this.charts.trafficIn !== null) {
            this.charts.trafficIn.destroy();
        }
        if (this.charts.trafficOut !== null) {
            this.charts.trafficOut.destroy();
        }
    }
}
