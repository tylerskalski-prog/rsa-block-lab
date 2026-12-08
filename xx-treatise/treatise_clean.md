# Making Sense of $x^x$: A Complete, Super-Simple Guide With Every Math Step

## Overview: What This Guide Is All About

Imagine taking a number and multiplying it by itself that exact same number of times. For example, $3^3 = 3 \times 3 \times 3 = 27$, or $4^4 = 4 \times 4 \times 4 \times 4 = 256$. In math, we write this rule as $f(x) = x^x$. Because both the bottom number (the **base**) and the top number (the **exponent**) grow at the same time, the answers blow up to mind-boggling sizes almost right away. They grow far faster than normal powers like $2^x$, and even faster than factorials like $x!$.

A number like $17^{17}$ has 21 digits, far too many to picture. The easiest trick is to rewrite $x^x$ as a simple power of 10, written as $x^x = 10^y$. In this setup the number $y$ is just a "zero-counter": it tells you roughly how many zeros follow the 1.

This guide explains every piece of the math in everyday words while keeping every math symbol and proving every step from scratch. We will:

1. work backward from $x^x = 10^y$ using a special "undo button" called the Lambert $W$ function;
2. use basic speed math (calculus) to prove why a simple halfway guess nails big jumps like $17^{17} \approx 10^{20.92}$;
3. see how these exact numbers set hard limits in real computers, physics and disease modelling;
4. step onto a flat 2D map of complex numbers, where $z^z = 10^y$ splits into infinitely many answers; and
5. climb to the highest levels of modern math: continuous power towers (tetration) and the symbolic algebra of infinities (transseries).

Sections I–IV derive every step. Section V is a guided tour of research-level ideas, explained but not proved; its claims are sourced in "Sources and Checks" at the end.

## I. Working Backward: Solving $x^x = 10^y$ With the Lambert $W$ Function

In a normal power formula like $g(x) = b^x$ (for example, $2^x$), the bottom number $b$ stays frozen while only the top exponent $x$ climbs. With $f(x) = x^x$, the bottom and the top climb together, creating a double-powered explosion. To measure how many digits these giant answers have, we set our self-power equal to a power of 10:

$$x^x = 10^y$$

If you already know $x$ (for any positive number $x > 0$), finding the zero-counter $y$ is easy: take the base-10 logarithm ($\log_{10}$, which asks "10 to what power gives this number?") of both sides. Using the logarithm rule that pulls an upstairs exponent down to the ground floor, $\log_{10}(a^b) = b\log_{10}(a)$, we get

$$y(x) = x\log_{10}(x).$$

Working in reverse, starting with a target size $y$ (say, 18 zeros) and solving for $x$, is where high-school algebra hits a brick wall. No combination of square roots, fractions or ordinary logarithms can untangle an $x$ that sits downstairs and upstairs at the same time. To crack it open, we first apply the natural logarithm ($\ln$, the logarithm based on nature's growth number $e \approx 2.7182818$) to both sides and pull both exponents down in front:

$$\ln(x^x) = \ln(10^y) \;\Longrightarrow\; x\ln(x) = y\ln(10)$$

Next, a clever disguise. Because $e^{(\cdot)}$ and $\ln$ undo each other (like multiplying by 2 and dividing by 2), any positive $x$ can be rewritten as $e^{\ln(x)}$ without changing its value. Swapping the first $x$ for $e^{\ln(x)}$ puts the left side into a matching twin pattern, where the same chunk, $\ln(x)$, sits both on the ground floor and up in the exponent:

$$\ln(x)\cdot e^{\ln(x)} = y\ln(10)$$

Mathematicians invented a dedicated tool for exactly the twin pattern $w e^{w} = z$. It is called the **Lambert $W$ function**, and it is the reverse button for $h(w) = w e^{w}$: whenever $w e^{w} = z$, pressing the $W$ button gives back $w = W(z)$. Sticking to ordinary positive numbers for now, we use the main real branch of this tool, written $W_0$ (defined for every real $z \ge -e^{-1}$), on both sides. Like a key in a padlock, $W_0$ strips away the $e^{\ln(x)}$ wrapper and leaves $\ln(x)$ alone:

$$\ln(x) = W_0\big(y\ln(10)\big)$$

To get $x$ by itself, raise $e$ to the power of both sides. We can also write the same answer as a fraction: dividing both sides of $W(z)\,e^{W(z)} = z$ by $W(z)$ gives $e^{W(z)} = \dfrac{z}{W(z)}$. Together:

$$x = e^{W_0(y\ln 10)} = \frac{y\ln(10)}{W_0\big(y\ln(10)\big)}$$

For every target $y \ge 0$ this is the only real answer. (Below $x = 1$, $x^x$ dips to a minimum of $e^{-1/e} \approx 0.6922$ at $x = 1/e \approx 0.3679$, so a target between $y \approx -0.1598$ and $y = 0$ has a second real answer, given by the other real branch, $W_{-1}$.)

Let us run a real number through this formula with our main example, $x^x = 10^{18}$ (a 1 followed by 18 zeros, so $y = 18$):

- The input is $z = 18\ln(10) \approx 18 \times 2.302585 \approx 41.446532$.
- The Lambert $W$ button gives $W_0(41.446532) \approx 2.722759$.
- Raising $e$ to that power gives $x = e^{2.722759} \approx 15.222257$.

Checking the whole numbers on either side of 15.22 confirms it: $15^{15} \approx 4.3789 \times 10^{17}$ (just under 18 zeros), while $16^{16} \approx 1.8447 \times 10^{19}$ (already more than ten times bigger than $10^{18}$).

### Reference Table 1: Whole-Number Values of $x^x$ ($x = 1$ to $17$)

<div class="table-1">

| $x$ | Exact value of $x^x$ | Scientific notation | Zero-counter $y = x\log_{10}(x)$ |
|---:|------------------------------------------:|---------------------------:|----------------:|
| 1 | 1 | $1.0000 \times 10^{0}$ | 0.0000 |
| 2 | 4 | $4.0000 \times 10^{0}$ | 0.6021 |
| 3 | 27 | $2.7000 \times 10^{1}$ | 1.4314 |
| 4 | 256 | $2.5600 \times 10^{2}$ | 2.4082 |
| 5 | 3,125 | $3.1250 \times 10^{3}$ | 3.4949 |
| 6 | 46,656 | $4.6656 \times 10^{4}$ | 4.6689 |
| 7 | 823,543 | $8.2354 \times 10^{5}$ | 5.9157 |
| 8 | 16,777,216 | $1.6777 \times 10^{7}$ | 7.2247 |
| 9 | 387,420,489 | $3.8742 \times 10^{8}$ | 8.5882 |
| 10 | 10,000,000,000 | $1.0000 \times 10^{10}$ | 10.0000 |
| 11 | 285,311,670,611 | $2.8531 \times 10^{11}$ | 11.4553 |
| 12 | 8,916,100,448,256 | $8.9161 \times 10^{12}$ | 12.9502 |
| 13 | 302,875,106,592,253 | $3.0288 \times 10^{14}$ | 14.4813 |
| 14 | 11,112,006,825,558,016 | $1.1112 \times 10^{16}$ | 16.0458 |
| 15 | 437,893,890,380,859,375 | $4.3789 \times 10^{17}$ | 17.6414 |
| 16 | 18,446,744,073,709,551,616 | $1.8447 \times 10^{19}$ | 19.2659 |
| 17 | 827,240,261,886,336,764,177 | $8.2724 \times 10^{20}$ | 20.9176 |

</div>

## II. How Fast Digits Pile Up: Speed Math (Calculus) and Halfway Shortcuts

Even though $x^x$ balloons out of control, its zero-counter $y(x) = x\log_{10}(x)$ moves like a smooth and steady speedometer. To find exactly how many new digits you tack on each time $x$ steps up by $+1$, we take the **first derivative** $\frac{dy}{dx}$, which is calculus language for reading the speedometer at any moment $x$.

First, rewrite $\log_{10}(x)$ with natural logarithms using the standard swap rule $\log_{10}(x) = \frac{\ln(x)}{\ln(10)}$. Since $y(x)$ multiplies two changing pieces, $x$ and $\frac{\ln(x)}{\ln(10)}$, we use the **product rule** (speed of the first piece times the second, plus the first piece times the speed of the second), remembering that the speed of $x$ is 1 and the speed of $\ln(x)$ is $\frac{1}{x}$:

$$\frac{dy}{dx} = \frac{d}{dx}\left(x\cdot\frac{\ln(x)}{\ln(10)}\right) = (1)\cdot\frac{\ln(x)}{\ln(10)} + x\cdot\left(\frac{1}{x\ln(10)}\right)$$

In the second chunk the $x$ on top and the $x$ on the bottom cancel, leaving $\frac{1}{\ln(10)}$. Using the swap rule backward, $\frac{1}{\ln(10)}$ is simply $\log_{10}(e)$, and adding two logarithms multiplies their insides: $\log_{10}(x) + \log_{10}(e) = \log_{10}(ex)$. Everything simplifies into a clean speedometer formula:

$$\frac{dy}{dx} = \log_{10}(x) + \frac{1}{\ln(10)} = \log_{10}(ex) \approx \log_{10}(x) + 0.434294$$

![**Figure 1.** Top: the zero-counter $y(x) = x\log_{10}(x)$ for $1 \le x \le 18$, with three landmarks: $(10,\ 10.00)$, the root of $x^x = 10^{18}$ at $(15.2223,\ 18.00)$, and the 64-bit limit $16^{16} = 2^{64}$ at $(16,\ 19.2659)$. Bottom: the digit speed $\frac{dy}{dx} = \log_{10}(ex)$ on the same $x$-axis.](assets/figure_1_growth_and_speed.png)

This speedometer formula explains three big things about how $x^x$ behaves.

1. **The speed keeps rising, slowly.** An ordinary power of ten like $10^x$ adds a flat 1 new digit per step ($\frac{dy}{dx} = 1$). The digit speed of $x^x$ picks up pace: every time $x$ gets 10 times bigger, $\log_{10}(x)$ goes up by 1, so you gain one extra digit per step (about 1.434 digits per step at $x = 10$, 2.434 at $x = 100$ and 3.434 at $x = 1000$).
2. **Each step multiplies by about $e\cdot x$.** Adding $\log_{10}(ex)$ to the zero-counter is the same as multiplying $x^x$ by $e\cdot x$, and for large $x$ that is very nearly what one $+1$ step really does. Checking what happens as $x$ gets huge:
   $$\lim_{x\to\infty}\frac{(x+1)^{x+1}}{x^x\cdot x} = \lim_{x\to\infty}\left(1+\frac{1}{x}\right)^{x}\cdot\frac{x+1}{x} = e.$$
   Exactly, one step multiplies by $(x+1)^{x+1}/x^x$: at $x = 15$ that is 42.13, against $e\cdot 15 = 40.77$, about 3% off, while the halfway value $e\cdot 15.5 = 42.13$ matches to four digits.
3. **The nudge for a 10× jump keeps shrinking.** Because each $+1$ step packs in more new digits than the last, the small nudge $\Delta x_{10\times} \approx \frac{1}{\log_{10}(ex)}$ needed to make the answer 10 times bigger gets narrower and narrower. That formula is a straight-line estimate: Table 2 lists the exact nudges, found by solving $y(x + \Delta x) = y(x) + 1$. The estimate is 53% too big at $x = 1$ but within about 1% from $x = 10$ on.

### Reference Table 2: Digit Speed and Step-Size Shrinking Across Scales

| $x$ | Zero-counter $y = x\log_{10}(x)$ | Digit speed $\frac{dy}{dx} = \log_{10}(ex)$ | Exact nudge $\Delta x_{10\times}$ for a 10× jump |
|---:|---:|---:|---:|
| 1 | 0.0000 | 0.4343 digits / step | 1.5062 |
| 10 | 10.0000 | 1.4343 digits / step | 0.6902 |
| 15 | 17.6414 | 1.6104 digits / step | 0.6176 |
| 16 | 19.2659 | 1.6384 digits / step | 0.6073 |
| 100 | 200.0000 | 2.4343 digits / step | 0.4106 |
| 1,000 | 3,000.0000 | 3.4343 digits / step | 0.2912 |

### Why a halfway straight-line guess works so well

Now we can prove why a simple straight-line guess explains why $17^{17}$ lands between $10^{20}$ and $10^{21}$. To check how sharply the curve bends (its acceleration), take the **second derivative** $\frac{d^2y}{dx^2}$: the rate of change of $\frac{\ln(x)}{\ln(10)} + \frac{1}{\ln(10)}$. The second piece is a fixed number, so its rate of change is zero, leaving only the rate of change of $\frac{\ln(x)}{\ln(10)}$:

$$\frac{d^2y}{dx^2} = \frac{1}{x\ln(10)} \approx \frac{0.434294}{x}$$

Because $x$ sits in the bottom of the fraction, the bend flattens toward zero as $x$ grows, so $y(x)$ acts almost like a straight ruler over short stretches. In calculus, a **Taylor series** predicts a curve at a nearby spot $x_0 + \Delta x$ from its starting height, slope (first derivative) and bend (second derivative):

$$y(x_0+\Delta x) = y(x_0) + y'(x_0)\,\Delta x + \tfrac{1}{2}\,y''(x_0)\,(\Delta x)^2 + \tfrac{1}{6}\,y'''(x_0)\,(\Delta x)^3 + \cdots$$

Now step evenly to both sides of a middle point, from $x_0 - h$ to $x_0 + h$, and subtract the two Taylor series. The height terms cancel, and so do the bend terms: $\tfrac{1}{2}y''(x_0)h^2$ appears in both with the same sign. What survives is

$$y(x_0+h) - y(x_0-h) = 2h\,y'(x_0) + \tfrac{1}{3}\,y'''(x_0)\,h^3 + \cdots$$

so reading the speedometer at the exact midpoint removes the whole bend error, and only the much smaller third-derivative term is left. (The curve bends upward, so it sits slightly *above* the midpoint tangent line on *both* sides. It is the difference between the two sides that is bend-free.)

Using this trick to jump from $x = 15$ to $x = 17$ ($h = 1$), we read the speedometer at the halfway point $x_0 = 16$, where $y'(16) = \log_{10}(16e) \approx 1.638414$, and add two steps of that speed to the starting height $y(15) = 15\log_{10}(15) \approx 17.641369$:

$$y(17) \approx y(15) + 2\,y'(16) = 17.641369 + 2(1.638414) = 20.918198$$

The true value is $y(17) = 17\log_{10}(17) \approx 20.917632$. The halfway guess misses the zero-counter by just 0.000566. That matches the leftover term: $y'''(16) = -\frac{1}{16^2\ln(10)} \approx -0.001696$, so the halfway guess comes out high by $0.001696/3 \approx 0.000565$. On the final gigantic number $17^{17} \approx 8.2724 \times 10^{20}$, that is an error of about 0.13% (under 0.14%).

### A shortcut for the $W$ button itself

If you are dealing with a huge target $y$ and have no calculator with a built-in Lambert $W$ button, you can build a shortcut from plain natural logarithms. Start from $W_0(z)\,e^{W_0(z)} = z$ (where $z = y\ln(10)$) and take $\ln$ of both sides:

$$W_0(z) + \ln\big(W_0(z)\big) = \ln(z) \;\Longrightarrow\; W_0(z) = \ln(z) - \ln\big(W_0(z)\big)$$

When $z$ is huge, $W_0(z)$ is fairly close to $\ln(z)$. Plugging $W_0(z) \approx \ln(z)$ into the right side gives a better guess, $W_0(z) \approx \ln(z) - \ln(\ln(z))$. Plugging *that* back in once more gives the famous three-piece shortcut:

$$W_0(z) = \ln(z) - \ln\big(\ln(z)\big) + \frac{\ln(\ln(z))}{\ln(z)} + O\!\left(\left(\frac{\ln(\ln(z))}{\ln(z)}\right)^{2}\right)$$

Testing it on a **googol** ($x^x = 10^{100}$, a 1 with 100 zeros), $z = 100\ln(10) \approx 230.2585$. Then $\ln(z) \approx 5.4392$ and $\ln(\ln(z)) \approx 1.6936$, giving

$$W_0(z) \approx 5.4392 - 1.6936 + \frac{1.6936}{5.4392} \approx 4.0569, \qquad x \approx \frac{230.2585}{4.0569} \approx 56.76,$$

within about 0.36% of the true answer $x \approx 56.9612$.

## III. Real-World Uses: Computer Limits, Secret Codes, and Outbreaks

Far from being just a math puzzle, $x^x = 10^y$ sets hard limits in the real world whenever a system's number of choices grows at the same time as the number of steps it takes.

**Computers and cybersecurity.** Programs that test every possible arrangement of $n$ items take $n!$ steps, and programs that check every branch of an unrestricted decision tree ($n$ choices at each of $n$ levels) take $n^n$ steps. The two are tied together by Stirling's factorial shortcut, $n! \approx \sqrt{2\pi n}\,(n/e)^n = n^n\cdot e^{-n}\sqrt{2\pi n}$. A 64-bit register holds exactly $2^{64} \approx 1.8447 \times 10^{19}$ different values, and $2^{64}$ is *exactly* $16^{16}$ (because $16^{16} = (2^4)^{16} = 2^{64}$). That is a limit on numbers, not on memory: today's x86-64 chips use only 48-bit virtual memory addresses, or 57-bit with 5-level paging. Solving $x^x = 10^y$ backward shows that $n = 16$ is the biggest problem size whose full $n^n$ search space a single 64-bit number can index: each of the $16^{16}$ possibilities is exactly one 64-bit word (16 hexadecimal digits), while $17^{17} \approx 8.27 \times 10^{20}$ is about 45 times too many and needs 70 bits. Only the count $2^{64}$ itself overflows, because the biggest 64-bit value is $2^{64} - 1$. The smaller $15^{15} \approx 4.38 \times 10^{17}$ is within 1% of the age of the universe in seconds (13.79 billion years $\approx 4.35 \times 10^{17}$ s), so at one guess per second a brute-force sweep of it would take about as long as the universe has existed. A single computer is far faster: at $10^9$ guesses per second it sweeps all $2^{64}$ possibilities in about 585 years, and large clusters of machines run many times faster still, which is why real encryption keys use 128 bits or more.

**Physics and heat science (thermodynamics).** The messiness (entropy) of a gas of $N$ identical molecules is measured by Boltzmann's formula $S = k_B\ln(\Omega)$, where the number of arrangements $\Omega$ includes a division by $N!$ (Gibbs' correction: swapping two identical molecules does not make a new arrangement). That brings in $\ln(N!) \approx N\ln(N) - N$. The same product rule we used in Section II gives $\frac{d}{dN}\big(N\ln(N) - N\big) = \big(\ln(N) + 1\big) - 1 = \ln(N)$. Because $\ln(N!)$ is subtracted, that $\ln(N)$ raises the chemical potential, the energy price of squeezing one extra molecule into the box: for an ideal gas, $\mu = kT\ln(n\lambda^3)$, where $n = N/V$ is the number of molecules per unit volume and $\lambda$ is their thermal wavelength.

**Disease tracking and viral spread.** In the basic SIR epidemic model (one well-mixed population), the final share of people ever infected, $R_\infty$, obeys the final-size equation

$$(1 - R_\infty)\,e^{\mathcal{R}_0 R_\infty} = S_0,$$

where $\mathcal{R}_0$ is the basic reproduction number and $S_0$ is the share of people who start out susceptible. Shuffling the symbols around turns it into the twin pattern $w e^{w} = z$, with $w = -\mathcal{R}_0(1 - R_\infty)$, and the Lambert $W$ button from Section I solves it exactly:

$$R_\infty = 1 + \frac{W_0\!\big(-\mathcal{R}_0\,S_0\,e^{-\mathcal{R}_0}\big)}{\mathcal{R}_0}.$$

For example, with $\mathcal{R}_0 = 2$ and nearly everyone susceptible ($S_0 \approx 1$), $R_\infty \approx 0.7968$: about 80% of the population is eventually infected if nothing intervenes. The other real branch, $W_{-1}$, gives only the "no outbreak" answer: with $S_0 = 1$, $W_{-1}(-2e^{-2}) = -2$ exactly, so $R_\infty = 0$. That is why $W_0$ is the right branch.

## IV. Stepping Onto a 2D Map: Complex Numbers and Spiral Parking Garages

So far $x$ has been a regular number on a one-dimensional line. Now widen the search onto the **complex plane**, where numbers have two coordinates: $z = a + bi$, an east-west real part $a$ plus a north-south imaginary part $bi$, with $i = \sqrt{-1}$. Here $z^z = 10^y$ changes dramatically. On the number line, $x^x = 10^{18}$ had only one answer ($x \approx 15.2223$). On the 2D map, spinning around a full circle ($2\pi$ radians, or 360 degrees) brings you back to where you started ($e^{w + 2\pi i k} = e^{w}$ for any whole number $k$). So the equation $w e^{w} = c$ (where $c = y\ln(10)$) splits into **infinitely many answers**: taking logarithms turns it into $w + \ln(w) = \ln(c) + 2\pi i k$, a separate equation with its own answer for each whole-number "floor" counter $k \in \mathbb{Z}$:

$$z_k = e^{W_k(y\ln 10)} = \frac{y\ln(10)}{W_k\big(y\ln(10)\big)}, \qquad k = 0, \pm 1, \pm 2, \ldots$$

![**Figure 2.** Domain colouring of the principal value of $f(z) = z^z = \exp(z\,\mathrm{Ln}\,z)$ for $-5 \le \mathrm{Re}(z) \le 18$, $-10 \le \mathrm{Im}(z) \le 10$. Hue shows the angle $\arg(z^z)$; the light and dark bands repeat once per factor of 10 in $|z^z|$. The dashed black line is the principal branch cut along $\mathrm{Re}(z) \le 0$. The dots are the roots $z_k$ of $z^z = 10^{18}$ for $k = -12 \ldots +12$, each a root on its own sheet $n = k$; the right panel stretches the lower chain about 1000× sideways to show it crossing $\mathrm{Re}(z) = 0$ at $k = \pm 7$.](assets/figure_2_complex_domain_coloring.png)

For any positive target $y > 0$, the ground floor $k = 0$ gives our familiar real answer $z_0 \approx 15.2223$. Every upper or lower floor ($k \ne 0$) pairs up with its opposite ($-k$) as exact north-and-south mirror twins: $z_{-k} = \overline{z_k}$. Together these dots form two mirror-image chains that curl in from $z_0$ toward the center $(0, 0)$ as $|k|$ grows.

We can see why they close in on the center from the large-$k$ shortcut $W_k(c) \approx \ln(c) + 2\pi i k$. Dividing $c = y\ln(10)$ by a bottom number whose north-south part grows like $2\pi k$ shrinks the distance from the center in inverse proportion to $k$:

$$z_k \approx \frac{y\ln(10)}{\ln\big(y\ln(10)\big) + 2\pi i k} \;\Longrightarrow\; \mathrm{Im}(z_k) \approx -\frac{y\ln(10)}{2\pi k}$$

For $z^z = 10^{18}$, the chains start on the right at $z_0 \approx 15.2223$ and curve inward through $z_{\pm 1} \approx 2.7947 \mp 7.0306i$ and $z_{\pm 2} \approx 0.4334 \mp 3.6785i$. They cross the north-south line into negative territory at $k = \pm 7$, where $\mathrm{Re}(z_{\pm 7}) \approx -0.0005$, and then run into the center $(0, 0)$ from just left of the north-south line, getting closer forever without ever landing on it. They do **not** circle the center: the compass angle of $z_k$ never gets past about $-90.5°$ (lower chain) or $+90.5°$ (upper chain), so each chain turns through only about a quarter circle in total.

The crossing at $k = \pm 7$ is no accident. Because $z = e^{W}$, the east-west part of $W_k$ is exactly $\ln\lvert z_k\rvert$, and because $z = c/W$, $z_k$ lies east of the north-south line exactly when $W_k$ does. So each chain crosses that line exactly where it slips inside the circle $\lvert z\rvert = 1$: $\lvert z_{\pm 6}\rvert \approx 1.1471$ but $\lvert z_{\pm 7}\rvert \approx 0.9773$. The large-$k$ shortcut says when: $\mathrm{Re}(W_k) \approx \ln(c) - \ln\lvert\ln(c) + 2\pi i k\rvert$, which turns negative once $\lvert\ln(c) + 2\pi i k\rvert > c \approx 41.45$, first at $k = 7$.

### Reference Table 3: Complex Answers $z_k$ of $z^z = 10^{18}$ ($k = 0$ to $\pm 7$)

| Floor $k$ | East-west part $\mathrm{Re}(z_k)$ | North-south part $\mathrm{Im}(z_k)$ | Distance from center $\lvert z_k\rvert$ |
|---:|---:|---:|---:|
| 0 | 15.2223 | 0.0000 | 15.2223 |
| ±1 | 2.7947 | ∓7.0306 | 7.5657 |
| ±2 | 0.4334 | ∓3.6785 | 3.7040 |
| ±3 | 0.1199 | ∓2.3857 | 2.3887 |
| ±4 | 0.0420 | ∓1.7563 | 1.7568 |
| ±5 | 0.0152 | ∓1.3880 | 1.3881 |
| ±6 | 0.0044 | ∓1.1471 | 1.1471 |
| ±7 | −0.0005 | ∓0.9773 | 0.9773 |

At the same time, computing $z^z = e^{z\ln(z)}$ going *forward* produces infinitely many values for a single spot on the map. Writing a complex point using its distance $r$ and compass angle $\theta$ as $z = a + bi = re^{i\theta}$, its natural logarithm can include any whole number $n$ of extra full laps around the center: $\ln(z) = \ln(r) + i(\theta + 2\pi n)$. Multiplying this by $z = a + bi$ and expanding $(a + bi)\cdot i(2\pi n) = -2\pi n b + i(2\pi n a)$ splits the result into three clear pieces:

$$z^z = e^{(a+bi)\ln_0(z)}\cdot e^{-2\pi n b}\cdot e^{i(2\pi n a)}, \qquad n \in \mathbb{Z}$$

Here $\ln_0$ means the principal logarithm (the $n = 0$ lap). Look closely at the middle piece, $e^{-2\pi n b}$. Whenever $z$ is off the east-west equator ($b \ne 0$), taking an extra lap around the center ($n \ne 0$) does not just spin the compass angle of $z^z$: it physically stretches or shrinks its **size** by $e^{-2\pi n b}$. To stop $z^z$ from jumping wildly, mathematicians slice the map along the west equator (angle $\theta = \pi$, called a **branch cut**) and stack infinitely many copies of the map like a spiral parking garage, creating a **Riemann surface** where walking in a circle around $(0, 0)$ smoothly drives you up or down to the next level.

This is also where the roots $z_k$ live. Each $z_k$ with $k \ne 0$ solves $z^z = 10^{18}$ on parking level $n = k$, not on the ground level. If you type $z_1 \approx 2.7947 - 7.0306i$ into a calculator's principal $z^z$, you get a small number (about $0.018 + 0.063i$), not $10^{18}$. That is why, in Figure 2 (which colours only the ground level), only $z_0$ sits on a $10^{18}$ contour.

## V. The Highest Abstractions: Smooth Power Towers, Hardy Fields, and Transseries

To climb higher than $x^x$, math steps up a ladder of stronger and stronger operations, called **hyperoperations**. Adding $x$ repeatedly gives multiplication ($x\cdot n$). Multiplying $x$ repeatedly gives powers ($x^n$). Raising $x$ to its own power repeatedly builds a **power tower**, called **tetration** and written <sup>n</sup>x: so <sup>2</sup>x = $x^x$, <sup>3</sup>x = $x^{(x^x)}$, and so on.

Stretching power towers from whole-number heights $n$ to fractional heights like <sup>2.5</sup>x requires building the reverse tool first: the **super-logarithm** ($\mathrm{slog}_b$), which counts how many times you have to press the logarithm button to shrink a giant number down to 1. Just as an ordinary logarithm turns multiplication into adding, the super-logarithm turns "raise $b$ to this power" into adding 1. That rule is called **Abel's functional equation**:

$$\mathrm{slog}_b\big(b^x\big) = \mathrm{slog}_b(x) + 1$$

Once you have $\mathrm{slog}_b$, smooth fractional tetration is just its reverse: <sup>t</sup>b = $\mathrm{slog}_b^{-1}(t)$. On the regular number line, though, there is a catch. Infinitely many wiggly curves obey $\mathrm{slog}_b(b^x) = \mathrm{slog}_b(x) + 1$, because you can add a small multiple of a repeating wave like $\sin\big(2\pi\cdot\mathrm{slog}_b(x)\big)$ (any multiple smaller than $1/(2\pi)$, so that slog still always increases) without breaking the $+1$ shift rule.

In 1950, mathematician Hellmuth Kneser built a natural, perfectly smooth (real-analytic) way to define fractional power towers, and the secret hides back in the 2D complex map. In 2017, Paulsen and Cowgill proved that a few natural conditions force Kneser's solution to be the only one, settling a conjecture of Trappmann and Kouznetsov. For any base $b > e^{1/e} \approx 1.4447$ (including $e$ and 10), the curve $b^x$ never touches the diagonal line $y = x$, meaning $b^x = x$ has no real answers. On the 2D complex map, however, there are infinitely many **fixed points** where $b^z = z$, solved once again by our Lambert $W$ button (rewriting $b^z = z$ as $\big(-\ln(b)\,z\big)\,e^{-\ln(b)\,z} = -\ln(b)$):

$$L_k = -\frac{W_k\big(-\ln(b)\big)}{\ln(b)}, \qquad k \in \mathbb{Z}$$

For base $b = e$, the two main fixed points are mirror twins: $L_0 = -W_0(-1) \approx 0.3181 - 1.3372i$ and $L_{-1} = \overline{L_0} \approx 0.3181 + 1.3372i$. Right next to a fixed point $L$, applying $z \mapsto e^{z}$ over and over acts just like multiplication by a single constant number $\lambda = e^{L} = L$, a straightening rule known as **Schröder's equation**, $\Psi(e^{z}) = \lambda\,\Psi(z)$. Kneser started from Schröder's straightening function at the upper fixed point $L_{-1} \approx 0.3181 + 1.3372i$, turned it into a smooth complex super-logarithm, and then used a famous geometry theorem, the **Riemann Mapping Theorem**, to reshape the region it lives on so that it matches its own mirror image along the east-west real line. That cancels every imaginary part on the real line and leaves a smooth real tetration curve <sup>t</sup>e. It places <sup>2.5</sup>e at about 179.1 (re-derived here by solving Kneser's equation numerically with `kneser.py`, which reproduces the published <sup>0.5</sup>e ≈ 1.6463542337512; the simpler straight-line interpolation gives about 181.3), smoothly between <sup>2</sup>e = $e^e \approx 15.15$ and <sup>3</sup>e = $e^{e^e} \approx 3.81 \times 10^{6}$.

![**Figure 3.** Left: the abstraction ladder from elementary powers ($b^x \leftrightarrow \log_b x$) through self-exponentials ($x^x \leftrightarrow W_k$) and smooth tetration (<sup>t</sup>b $\leftrightarrow \mathrm{slog}_b$) to asymptotic algebra (Hardy fields and transseries $\mathbb{T}$). Right: $\log_{10} f(x)$ for six growth classes on $1.5 \le x \le 6$. The Hardy order is a long-run statement: on this short stretch $x^x$ is still below $x^2$ until $x = 2$ and below $e^x$ until $x = e$.](assets/figure_3_abstraction_ladder.png)

At the highest peak of modern math, mathematicians stop plugging individual numbers into $x^x$ and instead treat whole growth curves as algebraic building blocks inside a **Hardy field**: a strictly ranked system for comparing how fast functions race toward infinity. Inside a Hardy field, every growth speed holds a permanent rank on an infinite ladder ($f \ll g$ means $f/g \to 0$):

$$1 \ll \ln\ln(x) \ll \ln(x) \ll x^{c} \ll e^{x} \ll x^{x} \ll e^{e^{x}} \ll {}^{x}e \qquad (c > 0)$$

To do exact symbolic algebra and calculus on every rung of this ladder up to any finite tower of exponentials such as $e^{e^x}$, mathematicians invented **logarithmic-exponential transseries** ($\mathbb{T}$), introduced independently in the 1980s by Écalle and by Dahn and Göring, and developed further by van den Dries, Macintyre and Marker. An ordinary Taylor series builds curves out of simple powers of $x$; a transseries builds them out of nested chains of exponentials and logarithms. Inside $\mathbb{T}$, the three-piece logarithm shortcut from Section II for $W_0(y\ln 10)$ is the start of an infinite transseries in $\ln(z)$ and $\ln(\ln(z))$, and that full transseries is the **exact symbolic reverse** of $x^x$ inside a self-contained system where every non-wiggling growth speed can be differentiated, integrated and reversed without breaking the rules. Tetration <sup>x</sup>e sits above every finite tower of exponentials, so it lies beyond even $\mathbb{T}$: every LE-transseries is bounded by some finite tower. Hardy fields reach further: in 1986 Michael Boshernitzan showed that they can contain such fast-growing "transexponential" functions.

### Reference Table 4: Summary of the Mathematical Abstraction Ladder

| Level | Core idea | Main rule | Reverse button | Where it lives |
|---|---|---|---|---|
| **1. Elementary** | Normal power ($b^x$) | $f(x+1) = b\cdot f(x)$ | Logarithm ($\log_b x$) | Line and plane ($\mathbb{R}$, $\mathbb{C}$) |
| **2. Self-exponential** | $x^x$ (= <sup>2</sup>x) | $x\ln(x) = y\ln(10)$ | Lambert $W$ ($W_k(z)$) | Multi-level Riemann surface |
| **3. Tetration** | Power tower (<sup>t</sup>b) | $\mathrm{slog}_b(b^x) = \mathrm{slog}_b(x) + 1$ | Super-logarithm ($\mathrm{slog}_b\,x$) | Kneser's Riemann map |
| **4. Asymptotic algebra** | Growth class ($[f]_\infty$) | $\lim_{x\to\infty} f(x)/g(x)$ | Symbolic reverse in $\mathbb{T}$ | Hardy fields and transseries |

## Notes on This Edition

Every number in this edition was recomputed with `check_numbers.py` (40-digit mpmath, cross-checked against `scipy.special.lambertw`, an SIR integration and an independent Kneser solver; 395 checks). The following changes were made to the previous PDF/Google Docs export.

| Where | Previous text | This edition | Why |
|---|---|---|---|
| §I | $W_0(41.446532) \approx 2.722760$ | $\approx 2.722759$ | $W_0 = 2.7227586\ldots$ |
| §II | Curve "dips below the ruler on the left and rises above on the right" | Bend terms cancel in the difference; the curve is above the midpoint tangent on both sides | The curve bends upward ($y'' > 0$) |
| §II | `$0.14\%$` (raw LaTeX) | "about 0.13% (under 0.14%)" | Export glitch; actual error 0.1304% |
| §II | Googol: $W_0 \approx 4.0570$, "within `$0.35\%$`" | $\approx 4.0569$, "about 0.36%" | $W_0 \approx 4.05695$; error is 0.359% |
| §III | $2^{64}$ "sits right next to" $16^{16}$ | $2^{64} = 16^{16}$ exactly | $(2^4)^{16} = 2^{64}$ |
| §III | Brute force "longer than the age of the universe" | True only at one guess per second; $2^{64}$ at $10^9$/s ≈ 585 years | Corrected claim |
| §III | "$n = 15$ is the biggest" $n^n$ that fits a 64-bit register; "hard memory-address ceiling" | $n = 16$: $16^{16} = 2^{64}$ is exactly the set of 64-bit words; only the count $2^{64}$ overflows. x86-64 addresses are 48- or 57-bit | Indexing vs counting; address width |
| §III | Chemical potential from $\frac{d}{dN}(N\ln N) = \ln N + 1$ | $\frac{d}{dN}(N\ln N - N) = \ln N$ | Stirling's $-N$ term cancels the $+1$ |
| §III | $\Omega$ "acts like $N!$" | $\Omega$ includes a division by $N!$; $\mu = kT\ln(n\lambda^3)$ | Gibbs' correction for identical molecules |
| §II | Adding $\log_{10}(ex)$ "is the exact same thing" as one $+1$ step | Approximately, for large $x$ (3% off at $x = 15$) | $(x+1)^{x+1}/x^x = 42.13$ vs $15e = 40.77$ |
| Table 2 | Nudge column 2.3026, 0.6972, 0.6210, 0.6103, 0.4108 (linear estimate) | Exact nudges 1.5062, 0.6902, 0.6176, 0.6073, 0.4106 | Estimate is 53% high at $x = 1$ |
| §III | "Same Lambert $W$ formula" (not shown) | Explicit $R_\infty$ formula and a worked example | Completeness |
| §IV | "Double whirlpool … loops infinitely around the center" | Two mirror-image chains, about a quarter turn each, no looping | $\arg z_k$ stays above $-90.51°$ for all $k \ge 1$ |
| §IV | Table 3 row ±6: $\mp1.1476i$, $\lvert z\rvert = 1.1476$ | $\mp1.1471i$, 1.1471 | Recomputed |
| §IV | Table 3 row ±7: $\mp0.9781i$, $\lvert z\rvert = 0.9781$ | $\mp0.9773i$, 0.9773 | Recomputed |
| §IV | (not stated) | $z_k$ solves $z^z = 10^{18}$ on sheet $n = k$ | Explains Figure 2 |
| §V | Raw `$^{n}x$`, `$^{t}b$`, `$z \mapsto e^{z}$`, `\approx`, `\times` | Proper superscripts and symbols | Export glitch |
| §V | $L_0 = -W_0(-1) \approx 0.3181 + 1.3372i$ | $\approx 0.3181 - 1.3372i$; $L_{-1}$ is the $+$ one | Sign of $\mathrm{Im}\,W_0(-1) > 0$ |
| §V | <sup>2.5</sup>e ≈ 38.07 | ≈ 179.1, re-derived with `kneser.py` | 38.07 would need <sup>0.5</sup>e ≈ 1.29; linear interpolation alone gives 181.3 |
| §V | Kneser "proved there is only one" natural way | Kneser built it (1950); uniqueness proved by Paulsen and Cowgill (2017) | Attribution |
| §V | Two halves "glued" by the Riemann Mapping Theorem | Schröder function at the upper fixed point, then a Riemann map that makes it real on the real line | Matches the sources |
| §V | Transseries handle "every rung" of the ladder | Every rung up to finite towers; <sup>x</sup>e lies beyond $\mathbb{T}$ | LE-transseries are bounded by finite towers |
| §V | Transseries "developed by Écalle and, independently, by van den Dries, Macintyre and Marker" | Introduced independently by Écalle and by Dahn and Göring; developed by van den Dries, Macintyre and Marker | Attribution |
| §V | "Add any repeating wave" | A small multiple (below $1/(2\pi)$) | Larger waves make slog non-monotonic |
| §V | Three-piece shortcut "is the exact symbolic reverse" | It is the start of the full transseries that is the exact reverse | A truncation is not exact |
| Table 1 | Exact values for $x = 14$–17 clipped | Right-aligned, no-wrap column | Layout |

## Sources and Checks

Every number above is recomputed by `check_numbers.py` (395 checks). The claims that rest on the literature or on hardware documentation, with the source checked for each:

| Claim | Source |
|---|---|
| Kneser's construction (1950): Schröder function at the upper fixed point $0.318 + 1.337i$, then a Riemann map that makes the result real on the real line | H. Kneser, *J. reine angew. Math.* 187 (1950) 56–67; construction as summarised in ["Kneser's Super Logarithm" (Tetration Forum)](https://tetrationforum.org/showthread.php?tid=213) |
| Natural conditions force Kneser's solution to be unique; settles a Trappmann–Kouznetsov conjecture | W. Paulsen, S. Cowgill, "Solving F(z + 1) = b^F(z) in the complex plane", *Adv. Comput. Math.* 43 (2017) 1261–1282, [doi:10.1007/s10444-017-9524-1](https://doi.org/10.1007/s10444-017-9524-1) |
| <sup>0.5</sup>e ≈ 1.6463542337512, <sup>2.5</sup>e ≈ 179.1 | Re-derived independently by `kneser.py` (Kouznetsov's Cauchy-integral method; two resolutions agree to 12 digits; residual < 10⁻¹³) |
| Hardy fields can contain transexponential functions | M. Boshernitzan, "Hardy fields and existence of transexponential functions", *Aequationes Math.* 30 (1986) 258–280, [doi:10.1007/BF02189932](https://doi.org/10.1007/BF02189932) |
| Every LE-transseries is bounded by a finite tower of exponentials, so tetration is excluded | [Transseries (Wikipedia)](https://en.wikipedia.org/wiki/Transseries) |
| Transseries introduced independently by Écalle and by Dahn and Göring in the 1980s; developed by van den Dries, Macintyre and Marker | Aschenbrenner, van den Dries, van der Hoeven, [survey](https://www.mat.univie.ac.at/~maschenbrenner/pdf/hf-survey.pdf); [Transseries (Wikipedia)](https://en.wikipedia.org/wiki/Transseries) |
| x86-64 virtual addresses are 48-bit, or 57-bit with 5-level paging | [Intel 5-level paging (Wikipedia)](https://en.wikipedia.org/wiki/Intel_5-level_paging); [Linux kernel docs](https://www.kernel.org/doc/html/v5.7/x86/x86_64/5level-paging.html) |
| Age of the universe 13.787 ± 0.020 Gyr | Planck 2018 results VI, [arXiv:1807.06209](https://arxiv.org/abs/1807.06209) |
| Ideal-gas chemical potential $\mu = kT\ln(n\lambda^3)$ from the $1/N!$ factor | [Tuckerman, *Statistical Mechanics*, §6.3](https://chem.libretexts.org/Bookshelves/Physical_and_Theoretical_Chemistry_Textbook_Maps/Advanced_Statistical_Mechanics_(Tuckerman)/06%3A_The_Grand_Canonical_Ensemble/6.03%3A_Ideal_Gas); also checked numerically with exact $\ln N!$ |
| SIR final size $R_\infty = 1 + W_0(-\mathcal{R}_0 S_0 e^{-\mathcal{R}_0})/\mathcal{R}_0$ | Derived in §III; checked by integrating the SIR equations ($\mathcal{R}_0 = 2$ gives 0.7968) |
