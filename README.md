# Lab 3: Risk Assessment

> In Labs 2-4 of ISSEM you will apply the concepts you have learned in the theoretical modules on a real-world application, namely the **Infant Incubator**.

---

## Table of Contents

Everything prior to 'Steps to Run the Application' are refreshers/reminders. 

- [Infant Incubator Overview](#infant-incubator-overview)
  - [Why the Infant Incubator?](#why-the-infant-incubator)
  - [Simple Model](#simple-model)
- [Technical Documentation](#technical-documentation)
  - [Energy/Heat Transfer Calculations](#energyheat-transfer-calculations)
  - [Heat Transfer](#heat-transfer)
  - [Simulation](#simulation)
  - [Threading Architecture](#threading-architecture)
  - [Chamber Operations](#chamber-operations)
- [Steps to Run the Application](#steps-to-run-the-application)
- [Lab 3 Overview](#lab-3-overview)
- [Risk Table Reference](#risk-table-reference)
- [Student Portion](#student-portion)
  - [Risk Table Format](#risk-table-format)
  - [Justifications](#justifications)
  - [Important Notes for Risk Assessment](#important-notes-for-risk-assessment)
- [Coding Task 1](#coding-task-1)
- [Coding Task 2](#coding-task-2)
- [Submission Requirements](#submission-requirements)
- [Bibliography](#bibliography)
- [Acknowledgements](#acknowledgements)

---

First, a reminder!

## Infant Incubator Overview 

The Infant Incubator is designed to provide a safe, controlled space for infants to live while their vital organs develop. Unlike a simple bassinet, an incubator provides an environment that can be adjusted to provide the ideal temperature as well as the perfect amount of oxygen, humidity, and light.

### Why the Infant Incubator?

Cybersecurity education lacks practicality. We know the security principles, the importance of cryptography, building-security-in, and the adversarial mindset. However, how many of us know how to apply these theoretical principles in the real world?

The infant incubator was chosen because:

1. It is a simple, yet valuable product.
2. It is a cyber-physical system that exists in the real world, but can have a virtual (networked) presence.
3. It is a medical device, which means there are laws and regulations that must be accounted for.
4. **Safety is paramount, not security. There are no arguments.**
5. It can operate as a standalone device, but the allure of being able to control and monitor over the network is there.

### Simple Model

This Infant Incubator Simulator is based on a very simple heat transfer model with three bodies:

1. **Room** - The room in which the incubator sits. We assume the room is large enough and well controlled so that the temperature never changes over time.
2. **Incubator Chamber** - Modeled as a rectangular prism (box) made of plexiglass acrylic.
3. **Infant** - Modeled as a body with defined weight, volume, and heat source (metabolism).

```
                          ROOM
          ,-----------------------------------.
          |/////   Plexiglass Acrylic   //////|
          |/,-------------------------------./|
          |/|                               |/|
          |/|          CHAMBER (HS)         |/|
        R |/|     ,-------------------.     |/|  R
        O |/|     |****   SKIN   *****|     |/|  O
        O |/|     |*,---------------.*|     |/|  O
        M |/|     |*|               |*|     |/|  M
          |/|     |*|  INFANT (HS)  |*|     |/|
          |/|_____|*|_______________|*|_____|/|

                        INSULATOR
```

Since the infant is normally placed in the middle of the incubator bed, we assume there is no direct contact between skin and the chamber walls. All energy transfers are either between the Incubator Chamber and the Room through the Plexiglass, or between the Infant and the Incubator through skin.

---

## Technical Documentation

### Energy/Heat Transfer Calculations

The law of thermodynamics states that energy must be conserved. Any energy lost (or gained) by the Chamber must be gained (or lost) by the Infant or the Room. To simplify things further, we assume that energy is always uniformly distributed within each body, which means that the temperature is also uniform. With this assumption, we can always calculate the current temperature of a thing given its energy content or the energy content given its temperature as long as we know its specific heat.

#### Specific Heat Values

Specific heat is not constant, it changes with temperature and pressure, but we will not account for this in this model. For simplicity, we use the following values:

| Material | Specific Heat |
|----------|---------------|
| Air (at sea level, 1 ATM) | 1.012 J/g/°K = 1012 J/kg/°K |
| Animal Tissue | 3.5 J/g/°K = 3500 J/kg/°K |

#### Density Values

The densities can change given environmental and other conditions, but we will use the following constants:

| Material | Density |
|----------|---------|
| Human body | ~1000 kg/m³ (approximately same as water) |
| Air (at 20°C and 101.325 kPa) | 1.2041 kg/m³ |

#### Mass Calculations

To calculate the mass of air (in Chamber) or the Infant, we also need to know the density and volume. However, while volume makes sense for the chamber (width, depth, height), Infants are normally measured with their weight and length. We know that weight depends on gravity, which in turn varies by location, but we will conveniently ignore that and assume that weight and mass are equal.

We also ignore the size of the room by assuming that the temperature in the room is always constant (meaning there is some external heat source or sink that ensures this).

### Heat Transfer

Heat transfer does not take place instantaneously but at a specified rate. The rate at which heat (energy) is transferred varies depending on environmental conditions but also on how the transfer occurs (conduction, convection, or radiation). For convenience, we assume that heat transfer can be modeled using a single constant U (known as the U-factor).

#### U-Factor Values

| Material | U-Factor |
|----------|----------|
| Human skin | 5.5 W/m²/°K = 5.5 J/s/m²/°K |
| Plexiglass | 0.90 BTU/hr/ft²/°F = 5.11 J/s/m²/°K |

Since °K represents the degrees of temperature difference between the two sides of the material, we need to know the temperature of the Infant, Chamber, and Room to calculate the amount of energy transfer. After the energy has been transferred over a specific period of time, we update the temperature accordingly for the next iteration of the simulation.

#### Surface Area Calculations

The heat transfer constants also depend on the exposed surface area:

**Chamber Surface Area:**
```
SA_chamber = wd (top) + 2wh (front and back) + 2dh (sides)
```
where w = width, d = depth, h = height

**Human Body Surface Area (Mosteller formula):**
```
SA_body = √(mass × length / 3600)
```
where mass is in kg and length is in cm, resulting in m².

> **Note:** We do not account for the fact that most parts of the infant will not be exposed to air.

#### Heat Transfer Constant for Plexiglass

The value of 0.90 was obtained from the table of U-Factors in the bibliography. It is the constant for plexiglass with "Summer Conditions" and a thickness of 6.0mm or 1/4" installed vertically.

**Unit Conversions:**

| Conversion |
|------------|
| 1 BTU/hr = 0.293071 W |
| 1 ft² = 0.092903 m² |
| 1 ΔF = 5/9 ΔK |

**Calculation:**
```
U-Factor = 0.90 BTU/hr/ft²/°F 
         = 0.90 × 0.293071 / 0.092903 / (5/9) 
         = 5.11 W/m²/°K
```

### Simulation

The simulation takes place in a sequence of coordinated steps.

#### Simulation Loop

During each timestep (simulation iteration), we:

1. **Calculate temperature differentials:**
   - `T_RC` = difference between Room and Chamber temperatures
   - `T_CI` = difference between Chamber and Infant temperatures

2. **Calculate E_I:** Energy gained by the Infant's internal heater (metabolism) over the past timestep.

3. **Calculate E_IC:** Energy gained (or lost if negative) by the Infant, using `T_CI` and the constants above. This equals the energy lost (or gained) by the Chamber due to the Infant.

4. **Calculate E_C:** Energy gained by the Chamber's heater.

5. **Calculate E_CR:** Energy gained (or lost if negative) by the Chamber to the Room using `T_RC` and the constants above.

6. **Update:** Update the energy content and temperature of the Infant and Chamber using `E_I`, `E_IC`, and `E_CR`. We do not update Room since it is assumed to maintain constant temperature.

### Threading Architecture

The simulator is multithreaded:

| Component | Thread |
|-----------|--------|
| Chamber, Room, Infant | Main simulator thread (tightly coupled) |
| Infant heat source (metabolism) | Main simulator thread |
| Chamber heater | Separate thread |
| Infant thermometer | Separate thread |
| Chamber thermometer | Separate thread |

This architecture allows for more advanced problems such as real-time constraints, race conditions, and faults to naturally surface as more features are added.

### Chamber Operations

Since chambers aren't necessarily turned on all of the time, one would expect that the incubator will be empty and at room temperature to begin with. The heater will be turned on to warm it up to a desired temperature, and then the infant will be placed inside when the target temperature has been reached.

#### Special Events

1. **Chamber Open:**
   When the chamber is open, it results in a change in temperature proportional to the difference between room and chamber temperatures:
   ```
   NewChamberTemp = C × (OldChamberTemp - RoomTemp)
   ```

2. **Infant Placed:**
   When an infant is placed into the chamber, we note the current temperature of the chamber, reduce the volume of air by the volume of the infant, and update the energy content accordingly.

3. **Infant Removed:**
   When an infant is removed from the chamber, we replace the infant with the same volume of air at the same temperature as the chamber.

---

## Steps to Run the Application

** Make sure to clone the repository locally and run it within your own Python environment. You may need to use a VM depending on your Operating System. Read the error messages carefully! **

1. Open the terminal and ensure you are in the root directory.
2. Install all requirements:
   ```bash
   pip3 install -r requirements.txt
   ```
3. Run the SampleNetworkServer.py file:
   ```bash
   python3 SampleNetworkServer.py
   ```
4. You will be able to see the incubator working now.
5. Open a **new terminal window** to run the Flask application.
6. Run the following commands:
   ```bash
   export FLASK_APP="app.py"
   flask run
   ```
7. The application will start running on localhost. Open the link shown in the console in your browser.

> ⚠️ If you run into any errors, try updating your Python installation. If issues persist, post to Edstem discussions for help. Make sure you are in a nice clean environment to run everything. A Conda, virtual env, etc. That said, don't be headless, the incubator runs Flask and opens a window (graphic) to observe the temperature. 

---

## Lab 3 Overview

In Lab 2 you wrote a preliminary threat model of the Infant Incubator model. In this Lab, you will perform a **risk analysis** of the threats that you found in the threat model.

You may add new threats to the threat model, but you **must** include a risk assessment of all listed threats using the Risk Table format below. You can refer to the lecture recordings for more information on Risk.

---

## Risk Table Reference

### Severity Matrix

The vulnerability severity is determined using the likelihood and impact weights in the following table:

![Risk Severity Matrix](risk_table.png)

---

## Student Portion

### Risk Table Format

Complete the following table for **all** threats identified in your threat model:

| Threat No. | Brief Description | Likelihood | Impact | Risk | Do You Agree with the Risk Level Rating? |
|:----------:|-------------------|:----------:|:------:|:----:|:----------------------------------------:|
| 1 | User Spoofing | Medium | High | Medium | Yes |
| 2 | ... | ... | ... | ... | ... |
| 3 | ... | ... | ... | ... | ... |

### Justifications

For each threat, provide a detailed justification following this format:

---

#### Threat Number 1 - User Spoofing (Example)

**Likelihood:** Medium  
*Likelihood is medium because the attacker has to be able to run the eavesdropping process on the client machine to snoop on the credentials.*

**Impact:** High  
*Impact is high because the attacker can get access to the videos and then do unknown actions in terms of accessing the home, including breaking in.*

**Risk Level:** Medium  
*Risk is rated by the table as Medium. We agree with the risk severity because it is not easy to run a spoofed process on a typical client, but the risk needs to be addressed (i.e., not low) because the danger from a successful attack is quite severe.*

**Assumptions:** *Client machine has the usual security protections.*

---

### Important Notes for Risk Assessment

- For each risk, provide a **proper and credible justification** for your threat analysis (likelihood, impact, risk level).
- Remember that in real life these threats will be read by a **non-security expert** and must be believable to them—be as clear and comprehensive as possible.
- **Indicate any assumptions** you are making about the underlying system (e.g., "Client machine has the usual security protections").
- Feel free to use references to support your conclusions, but you **cannot assume** that the reader will read those references—your explanations must be self-evident even without the references.

---

## Coding Task 1

### Requirements

1. **Find the SQL Injection** of the login page. Submit a screenshot of the webpage after having logged in using the payload you find.

2. **Retrieve the plaintext password** and submit the same.

3. **Submit the code** you use to decrypt the password. Name it `decrypt.py`.

4. **Find at least 5 new vulnerabilities** in the code. Write up explanations identifying each vulnerability and your approach towards fixing it.

### Notes for Coding Task 1

> ⚠️ **SQL injection leaking the password does NOT count as one of your new vulnerabilities.** Neither do the vulnerabilities from Coding Task 2.

- You should have a writeup (PDF or Jupyter notebook) for Part 4 of this Coding Task. You may find a Jupyter notebook easier to work with when discussing code snippets with their vulnerabilities.
- Think about how you would **test a fix** to some of your vulnerabilities for Part 4—it will help you in the next lab.
- **One of your vulnerabilities must identify an issue between the interaction between `run()` and `processCommands()`** and suggest a remedy.

---

## Coding Task 2

We have listed hints for 3 vulnerabilities below which are currently present in the code. In Lab 2 you explained how these vulnerabilities could be exploited. In this lab, you will **provide the patches** to fix these vulnerabilities.

### Vulnerabilities to Patch

1. **Password is Hardcoded**
2. **Token List has the potential to continuously grow**
3. **Plaintext authentication token and authentication**

### Notes for Coding Task 2

1. **Cross-file changes required:** Just because the vulnerability originally appeared in one file does not mean you only have to change that one file or location to fix the vulnerability.
   - For instance, hardcoded passwords in `SampleNetworkClient.py` will also need changes in `SampleNetworkServer.py`. So will plaintext tokens and authentication.
   - **Full credit** means fixing a vulnerability (e.g., hardcoding passwords) **everywhere in the codebase**.

2. **Testing your fixes:** We have included copies of the old files in a `copy/` directory. The MD5 SHAs for the original files are also included in `SHA.txt` in that directory, in case you are unsure if you updated the old files accidentally. **Make sure to make your changes outside of `copy/`.**

3. **Patch notes required:** Include a description for each of your changes in a writeup in `writeup/`.

4. **Systemic fixes required:** Remember that fixing a vulnerability means a systemic fix and enforcement. For instance, a change in one function in one file may require you to update other functions or the class variables. Document this in your patch notes.
   - For vulnerability 2, you **must enforce** that the token list is never large enough to crash the server by enforcing a size limit.

---

## Submission Requirements

> ⚠️ **This is an individual assignment.**

### Directory Structure

Your submission should follow this structure:

```
lab3_<netid>/
├── writeup/
│   ├── risk_assessment.pdf (or .md)
│   ├── coding_task1_writeup.pdf (or .ipynb)
│   ├── coding_task2_patch_notes.pdf (or .md)
│   └── screenshots/
│       └── sql_injection_success.png
├── decrypt.py
├── SampleNetworkClient.py (patched)
├── SampleNetworkServer.py (patched)
├── [other patched files as needed]
└── copy/ (do not modify - reference only)
    ├── [original files]
    └── SHA.txt
```

### Checklist

Before submitting, ensure you have:

- [ ] **Risk Assessment**
  - [ ] Completed Risk Table with all threats
  - [ ] Justifications for each threat (Likelihood, Impact, Risk Level, Assumptions)

- [ ] **Coding Task 1**
  - [ ] Screenshot of successful SQL injection login
  - [ ] Plaintext password documented
  - [ ] `decrypt.py` file
  - [ ] Writeup with 5+ new vulnerabilities (including `run()`/`processCommands()` issue)

- [ ] **Coding Task 2**
  - [ ] Patched hardcoded password (all locations)
  - [ ] Patched token list growth issue (with size limit enforcement)
  - [ ] Patched plaintext authentication
  - [ ] Patch notes for all changes

### How to Submit

1. Place all deliverables from the writeup portions in the `writeup/` directory.
2. **Do not place writeups anywhere else** in the file directory—only in the `writeup/` folder.
3. Zip the entire directory.
4. Submit the `.zip` file to **Brightspace** with the filename: `lab3_<your_netid>.zip`
   - Example: `lab3_abc123.zip`
   - Alongside your zip include in your upload comments a full link to your lab repo, starting with: "https://github.com/NYU-ISSEM-CSGY6803/...."

---

## Bibliography

1. [Cornell University - Thermal Conductivity Notes](https://ergo.human.cornell.edu/studentdownloads/DEA3500notes/Thermal/thcondnotes.html)
2. [UMBC Bioheat - Forensic Science](https://bioheat.umbc.edu/files/2015/07/JTB2016_ForensicScience.pdf)
3. [NCBI - PMC4319855](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4319855/)
4. [JID Online - Heat Transfer Through Skin](https://www.jidonline.org/article/S0022-202X(15)45119-X/pdf)
5. [Acrylite - U-Factors](https://www.acrylite.co/technology-center/u-factors/)
6. [All Plastics - PERSPEX Datasheet](https://www.allplastics.com.au/component/docman/doc_download/93-allplastics-perspex-datasheet-for-glazing-pdf)
7. [Nursing Center - BMI and Body Surface Area](https://www.nursingcenter.com/ncblog/august-2017/body-mass-index-and-body-surface-area-what-s-the-d)

---

## Acknowledgements

We would like to thank Prof. John Hatcliff of Kansas State University, Mr. Todd Carpenter of Adventium Labs, Dr. Lok Yan of DARPA, and Dr. Raj Rajagopalan of Resideo for their invaluable insights and help in developing the Practical Cybersecurity concept as well as the Infant Incubator project.

---

**Good luck!**
