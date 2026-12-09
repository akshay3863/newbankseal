Measured 2026-12-09T18:14:29.431Z on local production build (next start), commit de7c9b0, Chrome 158.0.8127.108, median of 5 runs.

### desktop (40 ms RTT, 10240 Kbps down, CPU 1x)

| Screen | TTFB | FCP | LCP | CLS | Load | Fully loaded | Requests | Transferred | JS | Repeat visit: requests / transferred / cache hits |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Home `/` | 168 ms | 552 ms | 588 ms | 0 | 872 ms | 1.23 s | 49 | 656.2 KB | 275.3 KB | 6 / 112.9 KB / 44 |
| Explore (search results) `/explore` | 188 ms | 488 ms | 488 ms | 0.001 | 672 ms | 869 ms | 42 | 400.1 KB | 170.2 KB | 10 / 68.4 KB / 32 |
| Listing detail `/listings/4-bhk-flat-in-kukatpally-hyderabad-063` | 290 ms | 668 ms | 688 ms | 0 | 825 ms | 913 ms | 31 | 436.6 KB | 149.5 KB | 9 / 58.3 KB / 22 |
| Bank page `/banks/state-bank-of-india` | 235 ms | 516 ms | 516 ms | 0 | 784 ms | 882 ms | 35 | 385.3 KB | 137.6 KB | 10 / 61.5 KB / 25 |
| Sign in `/sign-in` | 47 ms | 396 ms | 396 ms | 0 | 513 ms | 614 ms | 29 | 367.6 KB | 221.8 KB | 4 / 29.4 KB / 25 |

### mobile (150 ms RTT, 1638 Kbps down, CPU 4x)

| Screen | TTFB | FCP | LCP | CLS | Load | Fully loaded | Requests | Transferred | JS | Repeat visit: requests / transferred / cache hits |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Home `/` | 153 ms | 3.14 s | 3.30 s | 0 | 7.14 s | 7.14 s | 24 | 541.3 KB | 186.3 KB | 2 / 108.3 KB / 22 |
| Explore (search results) `/explore` | 153 ms | 2.38 s | 2.38 s | 0 | 5.22 s | 5.22 s | 23 | 366.0 KB | 170.2 KB | 2 / 59.8 KB / 21 |
| Listing detail `/listings/4-bhk-flat-in-kukatpally-hyderabad-063` | 259 ms | 2.40 s | 2.52 s | 0 | 4.35 s | 4.35 s | 23 | 425.3 KB | 149.5 KB | 2 / 50.9 KB / 21 |
| Bank page `/banks/state-bank-of-india` | 197 ms | 2.30 s | 2.30 s | 0 | 3.57 s | 3.57 s | 24 | 369.2 KB | 137.6 KB | 2 / 53.0 KB / 18 |
| Sign in `/sign-in` | 153 ms | 1.31 s | 1.31 s | 0 | 2.90 s | 3.19 s | 25 | 346.8 KB | 221.8 KB | 2 / 26.6 KB / 23 |

### Transferred by type, first visit, desktop

| Screen | document | fetch | font | image | other | script | stylesheet |
|---|---:|---:|---:|---:|---:|---:|---:|
| Home | 1 / 108.5 KB | 5 / 4.7 KB | 3 / 104.5 KB | 19 / 137.3 KB | 1 / 6.0 KB | 18 / 275.3 KB | 2 / 20.0 KB |
| Explore (search results) | 1 / 60.0 KB | 9 / 8.5 KB | 3 / 104.5 KB | 15 / 34.5 KB | 1 / 6.0 KB | 12 / 170.2 KB | 1 / 16.5 KB |
| Listing detail | 1 / 51.1 KB | 8 / 7.5 KB | 4 / 141.5 KB | 3 / 64.5 KB | 1 / 6.0 KB | 13 / 149.5 KB | 1 / 16.5 KB |
| Bank page | 1 / 53.3 KB | 9 / 8.5 KB | 4 / 142.6 KB | 8 / 20.9 KB | 1 / 6.0 KB | 11 / 137.6 KB | 1 / 16.5 KB |
| Sign in | 1 / 26.9 KB | 3 / 2.8 KB | 2 / 66.4 KB | 3 / 27.3 KB | 1 / 6.0 KB | 18 / 221.8 KB | 1 / 16.5 KB |
