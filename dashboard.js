(() => {
  "use strict";
  const snapshotClose = 45462;
  const basis = [
    ["p95",5,110600],["p90",10,101700],["p85",15,92150],["p80",20,84980],["p75",25,83150],["p70",30,79300],["p65",35,74740],["p60",40,67550],["p55",45,63790],["p50",50,60870],["p45",55,55190],["p40",60,47440],["Today",60.5,45462],["p35",65,32340],["p30",70,18840]
  ];
  const episodes = [
    ["3 Dec 2026","$53,460","$7.96B","top <0.1%","—","—","—","—"],
    ["23 Jan 2026","$89,223","$4.85B","top <0.1%","−24%","−12%","−26%","—"],
    ["21 Nov 2025","$84,887","$4.03B","top 0.10%","+4%","−21%","−9%","−29%"],
    ["5 Aug 2024","$54,779","$3.29B","top 0.14%","+6%","+25%","+83%","+108%"],
    ["30 Mar 2023","$27,927","$6.13B","top <0.1%","+5%","+8%","−6%","+150%"],
    ["18 Nov 2022","$16,607","$4.44B","top <0.1%","+1%","+44%","+64%","+120%"],
    ["13 Jun 2022","$22,361","$4.46B","top <0.1%","−11%","−3%","−23%","+15%"],
    ["9 May 2022","$31,091","$2.77B","top 0.11%","−3%","−25%","−31%","−11%"],
    ["21 Jan 2022","$36,469","$2.64B","top 0.12%","+6%","+11%","−36%","−37%"],
    ["26 Nov 2021","$54,007","$1.41B","top 0.24%","−6%","−29%","−45%","−70%"],
    ["18 Apr 2021","$56,322","$1.08B","top 0.16%","−24%","−44%","+9%","−28%"],
    ["23 Feb 2021","$48,432","$1.28B","top <0.1%","+8%","−21%","+2%","−23%"],
    ["11 Jan 2021","$35,027","$1.12B","top <0.1%","+29%","+71%","−4%","+22%"],
    ["12 Mar 2020","$5,559","$1.40B","top <0.1%","+23%","+78%","+82%","+931%"],
    ["5 Dec 2018","$3,745","$964M","top <0.1%","+3%","+3%","+126%","+98%"]
  ];
  const signals = [
    {name:"Coins in loss",reading:"12.17M BTC",threshold:"10.20M BTC",rule:"Top 1% of prior history",rank:"Seen this extreme or more on <0.1% of prior days",count:272,last:"4 Dec 2026",status:"FIRING",meaning:"Coins held at a loss"},
    {name:"Profit taking",reading:"$702M",threshold:"$5.65B",rule:"Top 0.25% of prior history",rank:"Seen this extreme or more on 13% of prior days",count:112,last:"23 Nov 2025",status:"QUIET",meaning:"Profit realised in a day"},
    {name:"Capitulation",reading:"$5.66B",threshold:"$2.94B",rule:"Top 0.25% of prior history",rank:"Seen this extreme or more on <0.1% of prior days",count:100,last:"4 Dec 2026",status:"FIRING",meaning:"Loss realised in a day"},
    {name:"Peak regret",reading:"$8.55B",threshold:"$5.23B",rule:"Top 0.25% of prior history",rank:"Seen this extreme or more on <0.1% of prior days",count:100,last:"4 Dec 2026",status:"FIRING",meaning:"Profit given back, realised as loss"},
    {name:"Seller exhaustion",reading:"0.605%",threshold:"0.015%",rule:"Bottom 0.5% of prior history",rank:"Seen this extreme or more on 97% of prior days",count:60,last:"15 Aug 2026",status:"QUIET",meaning:"Realised profit + loss as a share of realised cap"}
  ];
  const recent = [
    ["4 Dec 2026","Coins in loss","12.17M BTC","top <0.1%","$45,462"],
    ["4 Dec 2026","Capitulation","$5.66B","top <0.1%","$45,462"],
    ["4 Dec 2026","Peak regret","$8.55B","top <0.1%","$45,462"],
    ["3 Dec 2026","Coins in loss","11.63M BTC","top <0.1%","$53,460"],
    ["3 Dec 2026","Capitulation","$7.96B","top <0.1%","$53,460"],
    ["3 Dec 2026","Peak regret","$12.75B","top <0.1%","$53,460"],
    ["2 Dec 2026","Coins in loss","11.36M BTC","top <0.1%","$58,945"],
    ["1 Dec 2026","Coins in loss","11.02M BTC","top 0.1%","$59,687"],
    ["30 Nov 2026","Coins in loss","11.14M BTC","top 0.1%","$59,452"],
    ["29 Nov 2026","Coins in loss","11.29M BTC","top <0.1%","$59,191"],
    ["28 Nov 2026","Coins in loss","11.28M BTC","top <0.1%","$59,448"],
    ["27 Nov 2026","Coins in loss","11.18M BTC","top <0.1%","$59,619"],
    ["26 Nov 2026","Coins in loss","10.93M BTC","top <0.1%","$60,313"],
    ["25 Nov 2026","Coins in loss","10.79M BTC","top 0.2%","$60,273"]
  ];
  const priceObservations = [
    ["5 Dec 2018",3745],["12 Mar 2020",5559],["18 Nov 2022",16607],["30 Mar 2023",27927],
    ["5 Aug 2024",54779],["21 Nov 2025",84887],["23 Jan 2026",89223],
    ["25 Nov 2026",60273],["26 Nov 2026",60313],["27 Nov 2026",59619],["28 Nov 2026",59448],
    ["29 Nov 2026",59191],["30 Nov 2026",59452],["1 Dec 2026",59687],["2 Dec 2026",58945],
    ["3 Dec 2026",53460],["4 Dec 2026",45462]
  ];
  document.getElementById("basisRows").innerHTML = basis.map(([p,loss,price]) => {
    const change = ((price-snapshotClose)/snapshotClose)*100;
    return `<tr><td>${p}</td><td>${loss}%</td><td>$${price.toLocaleString("en-US")}</td><td>${p==="Today"?"—":(change>=0?"+":"")+change.toFixed(1)+"%"}</td></tr>`;
  }).join("");
  document.getElementById("episodeRows").innerHTML = episodes.map(row=>"<tr>"+row.map(c=>`<td>${c}</td>`).join("")+"</tr>").join("");
  document.getElementById("recentRows").innerHTML = recent.map(row=>"<tr>"+row.map(c=>`<td>${c}</td>`).join("")+"</tr>").join("");
  document.getElementById("signalCards").innerHTML = signals.map(s=>`
    <article class="signal-card"><h3>${s.name}</h3><div class="reading">${s.reading}</div><p class="status">${s.status}</p><p>Trigger level: ${s.threshold}</p><p>Signal rule: ${s.rule}</p><p>Today's historical rank: ${s.rank}</p><p>${s.meaning}</p><p>Fired ${s.count} times since 2012 · Last: ${s.last}</p></article>`).join("");
  document.getElementById("signalStrip").innerHTML = signals.map(s=>`<div><span class="label">${s.name}</span><strong>${s.status==="FIRING"?"● ":"○ "}${s.reading}</strong></div>`).join("");

  // Public market-data endpoint; no account credentials or trading permissions are used.
  const priceNode = document.getElementById("btcPrice");
  const priceChangeNode = document.getElementById("livePriceChange");
  const modeNode = document.getElementById("dataMode");
  const updatedNode = document.getElementById("updatedAt");
  const money = n => Number(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
  async function refreshSpotPrice() {
    try {
      const response = await fetch("https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BTCUSDT",{cache:"no-store"});
      if (!response.ok) throw new Error("Market data response "+response.status);
      const data = await response.json();
      const price = Number(data.lastPrice);
      const change = Number(data.priceChangePercent);
      if (!Number.isFinite(price) || !Number.isFinite(change)) throw new Error("Unexpected market data response");
      priceNode.textContent = money(price)+" USDT";
      priceChangeNode.textContent = "24h change: "+(change>=0?"+":"")+change.toFixed(2)+"% · 24h high "+money(data.highPrice)+" · low "+money(data.lowPrice);
      modeNode.textContent = "Live spot · Binance";
      modeNode.className = "pill success";
      updatedNode.textContent = "Price updated "+new Date().toLocaleTimeString();
    } catch (error) {
      modeNode.textContent = "Snapshot / live feed unavailable";
      modeNode.className = "pill warning";
      if (!priceNode.textContent.includes("USDT")) priceNode.textContent = "$45,462 snapshot";
      priceChangeNode.textContent = "Live spot feed could not be reached. On-chain figures below remain the supplied 4 Dec 2026 snapshot.";
      updatedNode.textContent = "Last snapshot: 4 Dec 2026";
    }
  }
  refreshSpotPrice();
  window.setInterval(refreshSpotPrice,30000);

  const labResult = document.getElementById("labResult");
  document.getElementById("runLab").addEventListener("click",()=>{
    const selected = ["metricSelect","smoothing","length","threshold","ranking","gap"].map(id=>document.getElementById(id).selectedOptions[0].textContent).join(" · ");
    labResult.textContent = "Selected configuration: "+selected+". Calculation is not run: the complete daily historical source series is not present in this repo. Supplied episode and forward-return tables remain reference results, not recalculated outputs.";
  });
  document.getElementById("resetLab").addEventListener("click",()=>{
    document.getElementById("metricSelect").value="Capitulation";
    document.getElementById("smoothing").selectedIndex=0;
    document.getElementById("length").value="off";
    document.getElementById("threshold").selectedIndex=0;
    document.getElementById("ranking").selectedIndex=0;
    document.getElementById("gap").selectedIndex=0;
    labResult.textContent="Reset to the supplied default: Capitulation · raw · length off · top 0.25% · all prior days · 30-day episode gap.";
  });
  document.querySelectorAll("#rangeControls button").forEach(btn=>btn.addEventListener("click",()=>{
    document.querySelectorAll("#rangeControls button").forEach(b=>b.classList.remove("active"));btn.classList.add("active");
    document.getElementById("rangeNote").textContent="Selected range: "+btn.textContent+". The supplied material contains selected observations, not a complete daily history, so chart points are not interpolated or expanded.";
  }));

  if (window.Chart) {
    const chartDefaults={responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:"#a8b5c8",boxWidth:10}},tooltip:{mode:"nearest",intersect:true}},scales:{x:{ticks:{color:"#8495ac",maxRotation:50,minRotation:25},grid:{color:"#243249"}},y:{ticks:{color:"#8495ac"},grid:{color:"#243249"}}}};
    new Chart(document.getElementById("timelineChart"),{type:"line",data:{labels:priceObservations.map(x=>x[0]),datasets:[{label:"Reported BTC close observations from supplied material",data:priceObservations.map(x=>x[1]),showLine:false,borderColor:"#7ca8ff",backgroundColor:"#7ca8ff",pointRadius:4,pointHoverRadius:7}]},options:chartDefaults});
    new Chart(document.getElementById("lossChart"),{type:"line",data:{labels:["4 Dec 2026"],datasets:[{label:"Supply in loss · snapshot",data:[60.5],showLine:false,borderColor:"#ff647c",backgroundColor:"#ff647c",pointRadius:7}]},options:{...chartDefaults,scales:{...chartDefaults.scales,y:{min:0,max:100,ticks:{color:"#8495ac",callback:v=>v+"%"},grid:{color:"#243249"}}}}});
    const ladder=basis.filter(x=>x[0]!=="Today").slice().reverse();
    new Chart(document.getElementById("basisChart"),{type:"line",data:{labels:ladder.map(x=>x[0]),datasets:[{label:"Cost-basis price by percentile · supplied snapshot",data:ladder.map(x=>x[2]),borderColor:"#3dd598",backgroundColor:"#3dd598",pointRadius:4,showLine:true,tension:.2}]},options:{...chartDefaults,scales:{...chartDefaults.scales,y:{type:"logarithmic",ticks:{color:"#8495ac",callback:v=>"$"+Number(v).toLocaleString()},grid:{color:"#243249"}}}}});
  } else {
    document.querySelectorAll(".chart-wrap").forEach(el=>el.innerHTML="<p class='muted'>Chart library unavailable. The source values remain available in the tables.</p>");
  }
  window.BitcoinDashboard = {referenceDate:"2026-12-04",basis,episodes,signals,recent,priceObservations,dataMode:"live-price-plus-historical-onchain-snapshot"};
})();