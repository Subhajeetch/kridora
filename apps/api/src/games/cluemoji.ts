import {
  CLUEMOJI_LIMITS,
  cluemojiActionSchema,
  emptySchema,
  type CluemojiReply,
  type CluemojiView,
  type RoomPlayer,
} from "@kridora/shared";
import { ApiError } from "../lib/errors";
import type { ServerGameModule } from "./types";

// One entry per line. Spaces keep emoji sequences intact, including flags and ZWJ.
function category(category: string, lines: string) {
  return lines
    .trim()
    .split("\n")
    .map((line) => {
      const [word, ...emojis] = line.trim().split(" ");
      return { category, word: word!, emojis };
    });
}

export const clues = [
  ...category(
    "Compound words",
    `
sunshine ☀️ ✨
starburst ⭐ 💥
starlight ⭐ 💡
moonwalk 🌙 🚶
snowstorm ❄️ ⛈️
rainstorm 🌧️ ⛈️
sandstorm 🏜️ 💨
raindrop 🌧️ 💧
snowfall ❄️ ⬇️
firewood 🔥 🪵 🪓
wildfire 🌲 🔥 🌲
campfire ⛺ 🔥 🪵
fireball 🔥 ⚽
fishbowl 🐟 🥣
fishcake 🐟 🍰
fishnet 🐟 🥅
fishbone 🐟 🦴
catnap 🐱 💤
doghouse 🐶 🏠
hotline 🔥 ☎️
hotspot 🔥 🔴
birdhouse 🐦 🏠
birdsong 🐦 🎵
eggshell 🥚 🐚
cowbell 🐄 🔔
horseshoe 🐴 👟
horsepower 🐎 ⚡
sheepdog 🐑 🐶
watchdog ⌚ 🐕
bullfrog 🐂 🐸
doorknob 🚪 🔘
beehive 🐝 🏠
beeswax 🐝 🕯️
buttermilk 🧈 🥛
cornbread 🌽 🍞
cornflakes 🌽 🥣
fruitcake 🍒 🎂
shortcake 🍓 🍰 🍦
cupboard ☕ 🪵
dishwasher 🍽️ 💦 🫧
sandcastle 🏖️ 🏰
schoolbag 🏫 🎒
schoolwork 🏫 📝
lunchbox 🥪 📦
matchbox 🔥 📦
shoebox 👟 📦
shoelace 👟 🎀
earphones 👂 🎧
earbud 👂 🌱
housework 🏠 🧹
houseplant 🏠 🪴
hometown 🏠 🏘️
honeydew 🍯 🍈
honeymoon 🍯 🌙
heartburn ❤️ 🔥
brainstorm 🧠 ⛈️
brainwash 🧠 🧼
daydream ☀️ 💭
nightlight 🌃 💡
nightfall 🌙 ⬇️
daytime ☀️ ⏰
bookcase 📚 🗄️
handwriting ✋ ✍️
newsstand 📰 🏪
bluebird 🔵 🐦
`,
  ),
  ...category(
    "Space",
    `
mars 🟥 🌍
saturn 🪐 💍
earth 🌎 🏠
moon 🌙 🐺
sun ☀️ 😎
star ⭐ 🌃
comet ☄️ 🧊
rocket 🚀 🔥
astronaut 👩‍🚀 🌕
galaxy 🌌 ⭐ 🌀
alien 🛸 👽
telescope 🔭 🌙
satellite 🛰️ 📡
eclipse 🌞 🌑
planet 🪐 🌍
`,
  ),
  ...category(
    "Nature",
    `
rainbow 🌧️ 🎀
sunflower ☀️ 🌻
waterfall 💧 ⬇️ 🏞️
snowflake ❄️ 🔍
sunrise ☀️ ⬆️ 🌄
sunset ☀️ ⬇️ 🌅
moonlight 🌙 💡
sunlight ☀️ 💡
rainforest 🌧️ 🌳 🌳
forest 🌲 🌳 🦉
jungle 🌴 🐒 🐍
desert 🏜️ 🐪
island 🏝️ 🌊
beach 🏖️ 🐚
ocean 🌊 🐋
river 🏞️ 🛶
lake 🏞️ 🎣 🦆
mountain 🏔️ 🧗
volcano ⛰️ 🔥
earthquake 🌍 🫨 🏚️
tornado 🌪️ 🏠
storm ⛈️ 💨
thunder 🌩️ 🔊
lightning 🌩️ ⚡
cloud ☁️ ✈️
rain ☁️ 💧 ☔
snow ❄️ ⛄
wind 💨 🍃
fog 🌫️ 🚗
ice 🧊 🥶
iceberg 🧊 🚢
wave 🌊 🏄
sand 🏖️ ⏳
mud 🌧️ 🟫 🐖
rock 🪨 ⛰️
cave 🦇 🪨 🔦
cliff ⛰️ 🌊 ⬇️
valley ⛰️ 🏡 ⛰️
canyon 🏜️ 🏞️
oasis 🏜️ 💧 🌴
pond 🐸 🪷
reef 🪸 🐠
shell 🐚 🦀
seaweed 🌊 🌿
bamboo 🐼 🎋
cactus 🌵 🏜️
palm 🌴 🥥
pine 🌲 🎄
maple 🍁 🇨🇦
tree 🌱 ➡️ 🌳
leaf 🍃 🌳
seed 🌱 💧
roots 🌳 ⬇️ 🥕
grass 🌱 🐄
flower 🌷 🐝
rose 🌹 ❤️
tulip 🌷 🇳🇱
lotus 🪷 💧
mushroom 🍄 🌲
clover 🍀 🤞
garden 🌷 🪴 🧑‍🌾
honeycomb 🍯 🪮
web 🕷️ 🕸️
nest 🐦 🪺
feather 🪶 🦜
egg 🐔 🥚
lava 🌋 🟠
fire 🪵 🔥
smoke 🔥 💨
shadow 🚶 ☀️ 👤
diamond 💎 💍
gold 🥇 💰
crystal 🔮 💎
fossil 🦖 🦴 🪨
spring 🌷 🐣 🌱
summer ☀️ 🏖️ 🍦
autumn 🍂 🎃
winter ❄️ 🧣 ⛄
`,
  ),
  ...category(
    "Animals",
    `
butterfly 🧈 🪰
dragonfly 🐉 🪰
grasshopper 🌱 🦗
firefly 🔥 🪰
ladybug 👩 🐞
honeybee 🍯 🐝
jellyfish 🍮 🐟
starfish ⭐ 🐟
goldfish 🥇 🐟
swordfish ⚔️ 🐟
catfish 🐱 🐟
clownfish 🤡 🐠
blowfish 💨 🐟
seahorse 🌊 🐴
seal 🌊 🦭
walrus 🦭 🦷
whale 🐋 💦
shark 🦈 🩸
dolphin 🐬 🏀
octopus 8️⃣ 🐙
squid 🦑 🖋️
crab 🦀 🏖️
lobster 🦞 🌊
shrimp 🦐 🍤
turtle 🐢 🥬
crocodile 🐊 🏞️
frog 🐸 🪰
snake 🐍 🍎
lizard 🦎 ☀️
chameleon 🦎 🌈
dinosaur 🦕 ☄️
ant 🐜 🍬
bee 🐝 🌼
beetle 🪲 🍃
mosquito 🦟 🩸
spider 🕸️ 8️⃣
snail 🐌 🏠
worm 🪱 🍏
caterpillar 🐛 🍃 🦋
scorpion 🦂 🏜️
bat 🦇 🌙
owl 🦉 🌙
eagle 🦅 🇺🇸
duck 🦆 💧
swan 🦢 🩰
penguin 🐧 🧊
flamingo 🦩 🩷
peacock 🦚 🪶
parrot 🦜 🗣️
pigeon 🐦 ✉️
rooster 🐓 🌅
chicken 🐔 🐣
turkey 🦃 🍂
goose 🪿 🪶
kiwi 🥝 🐦
ostrich 🐦 🏃 🥚
woodpecker 🪵 🐦 🔨
hummingbird 🎶 🐦 🌺
blackbird ⚫ 🐦
crow 🐦‍⬛ 🌽
lion 👑 🦁
tiger 🐯 🟠 ⚫
leopard 🐆 🟡 ⚫
cheetah 🐆 💨
zebra ⚫ ⚪ 🐴
giraffe 🦒 🌳
elephant 🐘 🥜
rhino 🦏 📯
hippo 🦛 💧
gorilla 🦍 🍌
monkey 🐒 🍌
panda 🐼 🎍
koala 🐨 🌿
kangaroo 🦘 🇦🇺
camel 🐫 🏜️
bear 🐻 🍯
wolf 🐺 🌕
fox 🦊 🍇
deer 🦌 🌲
reindeer 🎅 🦌
bison 🦬 🌾
skunk 🦨 🤢
raccoon 🦝 🗑️
beaver 🦫 🪵
otter 🦦 🪨
sloth 🦥 💤
hedgehog 🦔 🌵
squirrel 🐿️ 🌰
rabbit 🐰 🥕
hamster 🐹 🎡
mouse 🐭 🧀
rat 🐀 🪤
cat 🐱 🧶
kitten 🐈 🍼
dog 🐶 🦴
puppy 🐕 🍼
poodle 🐩 ✂️
cow 🐄 🥛
bull 🐂 🔴
calf 🐄 🍼
pig 🐷 🟤
sheep 🐑 🧶
goat 🐐 🏔️
horse 🐎 🏁
donkey 🫏 🥕
llama 🦙 ⛰️
unicorn 🐴 🌈 🦄
dragon 🐲 🔥
`,
  ),
  ...category(
    "Food & drink",
    `
popcorn 💥 🌽
pancake 🍳 🎂
cupcake ☕ 🍰
cheesecake 🧀 🍰
milkshake 🥛 🤝
watermelon 💧 🍈
pineapple 🌲 🍎
strawberry 🍓 🍰
blueberry 🔵 🫐
blackberry ⚫ 🫐
grape 🍇 🍷
raisin 🍇 ☀️
apple 🍎 🌳
pear 🍐 🌳
peach 🍑 🌸
cherry 🍒 🍨
banana 🍌 🐵
orange 🍊 🧃
lemon 🍋 😖
lime 🟢 🍋
mango 🥭 🌴
coconut 🥥 🥛
avocado 🥑 🍞
olive 🫒 🫙
tomato 🍅 🍝
potato 🥔 🍟
carrot 🥕 🐇
corn 🌽 🧈
cucumber 🥒 🥗
pickle 🥒 🫙
pepper 🌶️ 🔥
onion 🧅 😭
garlic 🧄 🧛
broccoli 🥦 🌳
lettuce 🥬 🍔
pumpkin 🎃 🥧
peas 🫛 🟢
beans 🫘 🥫
peanut 🥜 🧈
chestnut 🌰 🔥
eggplant 🥚 🌱
salad 🥬 🍅 🥒
soup 🥣 🥕 🥄
stew 🍲 🥩 🥕
curry 🍛 🌶️
rice 🍚 🌾
sushi 🍚 🐟 🥢
noodles 🍜 🥢
spaghetti 🍝 🍴
pasta 🇮🇹 🍝
pizza 🍕 🇮🇹
taco 🌮 🇲🇽
burrito 🌯 🇲🇽
burger 🍔 🍟
sandwich 🍞 🧀 🍞
toast 🍞 🔥
bread 🌾 🍞
bagel 🥯 🧀
butter 🧈 🍞
cheese 🥛 🧀
yogurt 🥛 🥣 🍓
milk 🐮 🥛
honey 🐝 🫙
jam 🍓 🫙
syrup 🍁 🥞
bacon 🐷 🍳
steak 🐄 🥩
sausage 🌭 🐖
meatball 🥩 ⚽
seafood 🌊 🦐 🦀
fries 🥔 🍔 🍟
chips 🥔 🧂
salt 🧂 🌊
sugar 🧊 🍬
flour 🌾 🥖
ketchup 🍅 🍟
mustard 🟡 🌭
barbecue 🔥 🍖
breakfast 🌅 🍳
lunch 🕛 🥪
dinner 🌆 🍽️
snack 🍿 🥨
dessert 🍰 🍨
cookie 🍪 🥛
cake 🎂 🕯️
donut 🍩 ☕
waffle 🧇 🍯
pie 🥧 🍏
chocolate 🍫 🤎
candy 🍬 🍭
lollipop 🍭 👅
pudding 🍮 🥄
brownie 🍫 🟫
gingerbread 🫚 🍞
marshmallow 🔥 🍡 ⛺
popsicle 🧊 🍭
smoothie 🍓 🍌 🥤
lemonade 🍋 💧 🧊
juice 🍊 🥤
coffee ☕ 😴
tea 🍵 🫖
water 💧 🚰
soda 🥤 🫧
espresso 🇮🇹 ☕
cocoa 🍫 ☕
`,
  ),
  ...category(
    "Places",
    `
airport ✈️ 🧳
station 🚆 🕰️
subway 🚇 🏙️
highway 🛣️ 🚙
railroad 🚂 🛤️
bridge 🌉 🚗
tunnel 🚂 ⛰️
lighthouse 💡 🏠 🌊
treehouse 🌳 🏠
farmhouse 🚜 🏠
greenhouse 🟢 🏠 🌱
houseboat 🏠 ⛵
castle 🏰 👑
palace 👸 🏰
pyramid 🇪🇬 🔺
igloo 🧊 🏠
tent ⛺ 🔥
barn 🚜 🐄
farm 👨‍🌾 🐄 🌾
zoo 🦁 🦒 🎟️
aquarium 🐠 🐡 🪸
circus 🎪 🤡
park 🌳 🛝
playground 🛝 🧒 ⚽
pool 🏊 💦
stadium 🏟️ ⚽
gym 🏋️ 💪
school 🏫 👩‍🏫
classroom 👩‍🏫 🪑 📚
library 📚 🤫
bookstore 📚 🛒
museum 🏛️ 🦖 🦴
cinema 🎬 🍿
hospital 🏥 🩺
pharmacy 💊 🏪
bank 🏦 💵
hotel 🏨 🛏️
office 💻 📎 🏢
factory 🏭 ⚙️
bakery 🍞 🥐 🏪
cafe ☕ 🥐
restaurant 🍴 👨‍🍳
market 🥕 🍎 🛒
mall 🛍️ 🏬
supermarket 🛒 🛍️ 🥦
church ⛪ 🔔
temple 🛕 🙏
mosque 🕌 🌙
prison 🔒 👮
city 🏙️ 🚕
village 🏡 🏡 🌳
skyscraper 🏙️ ☁️
camp ⛺ 🌲
paris 🇫🇷 🗼
london 🇬🇧 💂 🕰️
rome 🇮🇹 🏛️ 🍕
tokyo 🇯🇵 🗼 🍣
sydney 🇦🇺 🦘 🌉
dubai 🇦🇪 🏙️ 🏜️
venice 🇮🇹 🛶 🌉
india 🇮🇳 🏏
china 🇨🇳 🐼
japan 🇯🇵 🌸
france 🇫🇷 🥖
italy 🇮🇹 🍕 🍝
spain 🇪🇸 💃
greece 🇬🇷 🏛️
egypt 🇪🇬 🐪
brazil 🇧🇷 ⚽
mexico 🇲🇽 🌮 🌵
canada 🇨🇦 🍁 🏒
australia 🇦🇺 🐨
england 🇬🇧 ⚽
germany 🇩🇪 🥨
thailand 🇹🇭 🐘
nepal 🇳🇵 🏔️
africa 🌍 🦁 🐘
antarctica 🧊 🐧 ❄️
`,
  ),
  ...category(
    "Everyday things",
    `
toothbrush 🦷 🪥
toothpaste 🦷 🧴
toothpick 🦷 🪵
hairbrush 💇 🖌️
haircut 💇 ✂️
lipstick 👄 🖍️
sunglasses ☀️ 👓
raincoat 🌧️ 🧥
handbag ✋ 👜
backpack 🔙 🎒
suitcase 🤵 🧳
earring 👂 💍
necklace 💎 📿
bracelet ✋ 📿
watch ⌚ ⏰
ring 💍 💒
crown 👑 👸
helmet 🪖 🚲
gloves 🧤 ❄️
scarf 🧣 🥶
socks 🧦 👟
shoes 👟 👣
boots 🥾 🏔️
sandals 🩴 🏖️
dress 👗 💃
jeans 👖 🔵
shirt 👔 👕
hat 🎩 🐇
belt 👖 🔒
pocket 👖 🪙
button 👔 🔘
zipper 🤐 🧥
umbrella ☂️ 🌧️
wallet 💵 💳
key 🔐 🚪
lock 🔒 🔑
door 🚪 🔔
doorbell 🚪 🔔 👆
doormat 🚪 👣
window 🪟 ☀️
curtain 🪟 🙈
roof 🏠 ⬆️
stairs 👣 ⬆️ 🏠
bedroom 🛏️ 🚪
bathroom 🛁 🚪
kitchen 🍳 🔪
garage 🚗 🏠
basement 🏠 ⬇️
attic 🏠 📦 ⬆️
backyard 🏡 🌳 🐕
fence 🪵 🏡
mailbox ✉️ 📦
fireplace 🔥 🏠 🪵
chimney 🏠 💨 🎅
armchair 💪 🪑
bookshelf 📚 🪵
sofa 🛋️ 📺
table 🍽️ 🪑
pillow 🛏️ 🪶
blanket 🛏️ 🥶
lamp 💡 🛋️
candle 🕯️ 🔥
mirror 🪞 👀
clock 🕰️ 🕛
hourglass ⏳ ⌛
alarm ⏰ 🛌
bell 🔔 🎶
fan 🌀 🥵
fridge 🧊 🥛 🥦
freezer 🥶 🍦
oven 🔥 🍪
microwave ⚡ 🍲 ⏲️
toaster 🍞 ⚡
kettle 💧 ♨️ 🫖
teapot 🍵 🫕
teacup 🍵 ☕
teaspoon 🍵 🥄
cookbook 👨‍🍳 📖
bottle 🍼 💧
glass 🥛 💦
plate 🍽️ 🍝
fork 🍴 🥗
knife 🔪 🥩
spoon 🥄 🍲
chopsticks 🥢 🍚
bowl 🥣 🥛
soap 🧼 🫧
shampoo 🧴 💇
shower 🚿 🫧
towel 🚿 🧺
broom 🧹 🍂
bucket 🪣 💧
sponge 🧽 🫧
basket 🧺 🍎
laundry 👕 🧺 🫧
trash 🗑️ 🚮
hammer 🔨 🪵
saw 🪚 🌳
drill 🛠️ 🕳️
toolbox 🛠️ 📦
ladder 🪜 🧗
magnet 🧲 📎
battery 🔋 ⚡
lightbulb 💡 💭
flashlight 🔦 🌑
camera 📷 🖼️
photo 📸 🖼️
selfie 🤳 😁
phone 📱 📞
smartphone 🧠 📱
laptop 💻 🔋
computer 🖥️ 🖱️
keyboard 🔑 ⌨️
headphones 🗣️ 🎧
microphone 🎤 🎶
speaker 🔊 🎵
television 📺 📡
remote 📺 🔘
radio 📻 📡
robot 🤖 ⚙️
internet 🌐 💻
email 💻 ✉️
password 🔒 🔤
website 🕸️ 💻
firewall 🔥 🧱
download ⬇️ 💾
upload ⬆️ ☁️
screenshot 🖥️ 📸
notebook 🎵 📖
bookmark 📖 🔖
textbook 🔤 📚
newspaper 📰 ☕
paper 🌳 📄
paperclip 📄 📎
pencil ✏️ 📝
pen 🖊️ 🖋️
crayon 🖍️ 🌈
eraser ✏️ ❌
ruler 📏 📐
scissors ✂️ 📄
glue 🧴 📄 📄
paintbrush 🎨 🖌️
blackboard ⬛ 👩‍🏫
chalk 🏫 ✍️
letter ✉️ 📬
stamp ✉️ 🏷️
calendar 📅 🗓️
map 🗺️ 📍
compass 🧭 🗺️
passport 🛂 ✈️
ticket 🎟️ 🎬
money 💵 💰
coin 🪙 🏦
gift 🎁 🎀
balloon 🎈 💨
kite 🪁 🌬️
doll 🪆 👧
teddy 🧸 🐻
puzzle 🧩 🧠
snowman ❄️ 👨
snowball ❄️ ⚽
snowboard ❄️ 🛹
skateboard 🛼 🪵
surfboard 🌊 🏄 🪵
wheelchair 🛞 🪑
`,
  ),
  ...category(
    "People",
    `
firefighter 🔥 🚒 🧑‍🚒
cowboy 🐄 👦
cowgirl 🐄 👧
snowboarder 🏂 ❄️
lifeguard 🛟 🏊
fisherman 🎣 👨
mailman ✉️ 👨
milkman 🥛 👨
policeman 🚓 👨
superhero 🦸 💪
detective 🔎 🕵️
scientist 🧪 🔬
doctor 🩺 🥼
nurse 💉 🏥
dentist 🦷 🩺
pilot 🧑‍✈️ ✈️
sailor ⚓ ⛵
pirate 🏴‍☠️ 💰
driver 🚗 🪪
mechanic 🔧 🚗
farmer 🚜 🌾
gardener 🌷 🧑‍🌾
builder 🧱 👷
chef 👨‍🍳 🍳
baker 🥖 👩‍🍳
waiter 🍽️ 🤵
teacher 🧑‍🏫 📚
student 🎒 📝
artist 🎨 🧑‍🎨
painter 🖌️ 🖼️
writer ✍️ 📖
singer 🎤 🎵
dancer 💃 🎶
actor 🎬 🎭
director 🎥 📣
photographer 📸 🧑
magician 🎩 🪄
clown 🤡 🎈
king 👑 👨
queen 👑 👩
princess 👑 👧
prince 👑 👦
knight ⚔️ 🛡️ 🐎
wizard 🧙 🪄
witch 🧙‍♀️ 🧹
fairy 🧚 ✨
mermaid 👩 🐟
vampire 🧛 🩸
ghost 👻 🏚️
zombie 🧟 🧠
baby 🍼 👶
twins 👶 👶
family 👨‍👩‍👧 🏡
friends 🧑‍🤝‍🧑 ❤️
bride 👰 💐
groom 🤵 💍
`,
  ),
  ...category(
    "Travel",
    `
airplane 💨 ✈️
sailboat ⛵ 💨
speedboat 💨 🚤
spaceship 🌌 🚢
submarine 🌊 ⬇️ 🚢
ship 🚢 ⚓
canoe 🛶 🪵
ferry 🚢 🚙
helicopter 🚁 🏔️
train 🚆 🛤️
tram 🚋 🏙️
taxi 🚕 💵
ambulance 🚑 🏥
tractor 🚜 🌱
truck 🚚 📦
motorcycle 🏍️ 🪖
bicycle 🚲 2️⃣
scooter 🛴 🦶
traffic 🚗 🚙 🚕
crosswalk 🚶 🦓 🛣️
runway ✈️ 🛣️
seatbelt 🚗 🔒
wheel 🛞 🚗
anchor ⚓ 🌊
parachute 🪂 ✈️
elevator 🛗 ⬆️ ⬇️
vacation ✈️ 🏖️
`,
  ),
  ...category(
    "Games & sports",
    `
football 🦶 ⚽
basketball 🧺 🏀
baseball ⚾ 🧢
softball 🥎 🧤
handball ✋ 🤾
volleyball 🏐 🏖️
tennis 🎾 🏸
badminton 🏸 🪶
cricket 🏏 🦗
hockey 🏒 🧊
rugby 🏉 🏃
golf ⛳ 🏌️
bowling 🎳 🔟
boxing 🥊 🔔
karate 🥋 👊
fencing 🤺 ⚔️
archery 🏹 🎯
darts 🎯 🍻
cycling 🚴 🏁
racing 🏎️ 🏁
swimming 🏊 🌊
diving 🤿 🐠
surfing 🏄 🌊 ☀️
skiing 🎿 ⛄
skating ⛸️ 🧊
climbing 🧗 ⛰️
running 🏃 👟
marathon 🏃 🏅 🏁
yoga 🧘 🪷
wrestling 🤼 🏅
chess ♟️ 👑
cards 🃏 ♠️
poker 🃏 💰
dice 🎲 🎲
bullseye 🐂 👁️
goal 🥅 ⚽
trophy 🏆 🥇
medal 🏅 🎗️
team 👕 🤝 ⚽
`,
  ),
  ...category(
    "Daily life",
    `
birthday 🎂 🎈
wedding 💍 👰
party 🎉 🥳
picnic 🧺 🌳 🥪
camping ⛺ 🔥 🌲
fishing 🎣 🐟
hiking 🥾 ⛰️
shopping 🛒 🛍️
cooking 🧑‍🍳 🍲
baking 🧑‍🍳 🍪
bookworm 📚 🪱
reading 👀 📖
drawing ✏️ 🖼️
painting 🎨 🖼️
writing ✍️ 📝
singing 🎤 😮 🎶
dancing 🕺 💃
sleep 😴 🛌
dream 💤 💭
nightmare 😴 👹
homework 🏠 📝
exam 📝 ⏱️
recess 🏫 🛝
graduation 🎓 📜
workout 🏋️ 💦
hairdresser 💇 ✂️ 🪮
handshake ✋ 🤝
footprint 🦶 👣
fingerprint ☝️ 🔎
eyebrow 👁️ ⬆️
heartbeat ❤️ 🥁
heartbreak ❤️ 💔
sunburn ☀️ 🥵 🔴
headache 🤕 🧠
toothache 🦷 😖
fever 🤒 🌡️
cold 🥶 🤧
sneeze 🤧 🌼
laugh 😂 🤣
smile 😊 📸
tears 😢 💧
love ❤️ 💌
luck 🍀 🎲
idea 🧠 💡
music 🎵 🎸
movie 🎥 🍿
concert 🎤 🎸 🎟️
ballet 🩰 💃
guitar 🎸 🎶
piano 🎹 🎶
drum 🥁 🪘
violin 🎻 🎵
trumpet 🎺 🎵
fireworks 🎆 🎉
halloween 🎃 👻
christmas 🎄 🎅
easter 🐇 🥚
morning 🌅 ☕
noon ☀️ 🕛
night 🌙 🌃
midnight 🌙 🕛
weekend 📅 🛋️
bedtime 🛏️ 🕘
time ⏰ ⏳
`,
  ),
];

type Clue = (typeof clues)[number];
type Game = Pick<
  CluemojiView,
  | "phase"
  | "settings"
  | "round"
  | "turn"
  | "players"
  | "notices"
  | "deadline"
  | "pausedAt"
> & {
  matched: boolean;
  deck: Clue[];
  lastAward: number;
  attempts: { userId: string; nextAt: number }[];
};

// Keep recent words per seat across rematches while this Worker is warm.
// Match correctness only depends on the shuffled deck stored with the room.
const history = new Map<string, string[]>();
function deal(s: Game) {
  const recent = new Set(s.players.flatMap((p) => history.get(p.userId) ?? []));
  const fresh = clues.filter((c) => !recent.has(c.word));
  const pool = fresh.length >= s.settings.rounds ? fresh : [...clues];
  const random = crypto.getRandomValues(new Uint32Array(s.settings.rounds));
  for (let i = 0; i < random.length; i++) {
    const j = i + Math.floor((random[i]! / 2 ** 32) * (pool.length - i));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  s.deck = pool.slice(0, s.settings.rounds);
}

function next(s: Game, now: number) {
  if (!s.round) deal(s);
  s.phase = "playing";
  s.turn = crypto.randomUUID();
  s.round++;
  s.deadline = now + s.settings.seconds * 1000;
  s.lastAward = 0;
  s.attempts = [];
  for (const player of s.players) {
    player.gained = 0;
    const id = player.userId;
    const words = history.get(id) ?? [];
    history.delete(id);
    history.set(id, [...words.slice(-79), s.deck[s.round - 1]!.word]);
    if (history.size > 2000) history.delete(history.keys().next().value!);
  }
}

// Explicit allowlist for every socket, including get-state and spectators.
function view(s: Game): CluemojiView {
  const current = s.deck[s.round - 1];
  return {
    phase: s.phase,
    round: s.round,
    turn: s.turn,
    settings: s.settings,
    category: current?.category ?? "",
    emojis: current?.emojis ?? [],
    letters: current?.word.length ?? 0,
    answer:
      s.phase === "reveal" || s.phase === "finished" ? current!.word : null,
    deadline: s.deadline,
    pausedAt: s.pausedAt,
    players: s.players,
    notices: s.notices,
    serverTime: Date.now(),
  };
}

function presence(s: Game, online: readonly string[], now: number) {
  if (s.phase === "finished") return false;
  if (online.length < 2 && s.pausedAt === null) {
    s.pausedAt = now;
    return true;
  }
  if (online.length >= 2 && s.pausedAt !== null) {
    if (s.deadline) s.deadline += now - s.pausedAt;
    s.pausedAt = null;
    return true;
  }
  return false;
}

function solved(s: Game, roster: readonly RoomPlayer[]) {
  return roster.every(
    (p) =>
      !p.connected ||
      s.players.some((score) => score.userId === p.userId && score.gained > 0),
  );
}
function reveal(s: Game, now: number) {
  s.phase = "reveal";
  s.deadline = now + 5000;
}

function outcome(s: Game) {
  const players = [...s.players].sort((a, b) => b.score - a.score);
  const winnerUserId =
    players[0]?.score === players[1]?.score
      ? null
      : (players[0]?.userId ?? null);
  return {
    winnerUserId,
    placements: players.map((p) => ({
      userId: p.userId,
      placement: 1 + players.findIndex((other) => other.score === p.score),
      xpReward: !p.score ? 0 : p.userId === winnerUserId ? 120 : 40,
      ringsReward: !p.score ? 0 : p.userId === winnerUserId ? 25 : 5,
    })),
  };
}

export const cluemojiGameModule: ServerGameModule<Game> = {
  slug: "cluemoji",
  eventPrefix: "cluemoji",
  stateEvent: "cluemoji:state",
  soloWaitGraceMs: 45000,
  createInitialState(players, matchedRoomCode) {
    const s: Game = {
      phase: "setup",
      settings: {
        rounds: CLUEMOJI_LIMITS.rounds.initial,
        seconds: CLUEMOJI_LIMITS.seconds.initial,
      },
      players: players.map(({ userId }) => ({ userId, score: 0, gained: 0 })),
      round: 0,
      turn: "",
      matched: Boolean(matchedRoomCode),
      deck: [],
      lastAward: 0,
      attempts: [],
      notices: [],
      deadline: 0,
      pausedAt: null,
    };
    if (s.matched) next(s, Date.now());
    return s;
  },
  getOutcome: outcome,
  isMatchEnded: (s) => s.phase === "finished",
  serializeStateForPlayer: view,
  onRoomPresenceChanged: presence,
  onPlayerLeft(s, id) {
    if (s.phase === "finished" && !s.matched) return false;
    s.players = s.players.filter((p) => p.userId !== id);
    return true;
  },
  handleAction(ctx, event, raw): CluemojiView | CluemojiReply {
    const { state: s, user } = ctx;
    if (event === "get-state") {
      emptySchema.parse(raw);
      return view(s);
    }
    if (event !== "action")
      throw new ApiError("VALIDATION_ERROR", "Unknown action.");
    const input = cluemojiActionSchema.parse(raw);
    const player = s.players.find((p) => p.userId === user.id);
    if (!player) throw new ApiError("FORBIDDEN", "Only players can play.");
    const now = Date.now();
    if (input.type === "guess") {
      if (
        s.phase !== "playing" ||
        s.turn !== input.turn ||
        s.pausedAt !== null ||
        now >= s.deadline ||
        player.gained
      )
        throw new ApiError("CONFLICT", "This guess is no longer available.");
      const clue = s.deck[s.round - 1]!;
      if (input.word.length !== clue.word.length)
        throw new ApiError("VALIDATION_ERROR", "Fill in every letter.");
      const last = s.attempts.find((a) => a.userId === user.id);
      if (last && now < last.nextAt)
        throw new ApiError(
          "RATE_LIMITED",
          "Take a moment before trying again.",
        );
      // Rate limit per seat across tabs. Misses never broadcast or trigger storage writes.
      if (last) last.nextAt = now + 600;
      else s.attempts.push({ userId: user.id, nextAt: now + 600 });
      if (clue.word !== input.word.toLowerCase()) return "miss";
      const time = Math.min(
        200,
        Math.ceil((200 * (s.deadline - now)) / (s.settings.seconds * 1000)),
      );
      // Reserve one point per remaining place even in a last-second pileup.
      // Keep lastAward if a solver leaves, so first place is only awarded once.
      const remaining = s.players.filter(
        (p) => !p.gained && p !== player,
      ).length;
      player.gained = s.lastAward
        ? Math.min(100 + Math.max(time, remaining), s.lastAward - 1)
        : 150 + time;
      s.lastAward = player.gained;
      player.score += player.gained;
      const name = ctx.players.find((p) => p.userId === user.id)!.name;
      s.notices.push({ userId: user.id, name, timestamp: now, round: s.round });
      if (s.notices.length > 40) s.notices.shift();
      if (solved(s, ctx.players)) reveal(s, now);
    } else {
      if (s.matched || ctx.matchmade || ctx.ownerId !== user.id)
        throw new ApiError(
          "FORBIDDEN",
          "Only the room owner can set up a private match.",
        );
      if (s.phase !== "setup")
        throw new ApiError("CONFLICT", "The match has started.");
      if (input.type === "settings") s.settings = input.settings;
      else {
        if (s.pausedAt !== null)
          throw new ApiError("CONFLICT", "Waiting for players to reconnect.");
        next(s, now);
      }
    }
    ctx.setState(s);
    ctx.broadcastState();
    return input.type === "guess" ? "correct" : "ok";
  },
  async onTick(ctx, now) {
    const s = ctx.state;
    if (s.players.length < 2) return ctx.endMatch();
    if (s.phase === "setup" || s.pausedAt !== null) return;
    if (s.phase === "finished") {
      if (s.deadline && now >= s.deadline) {
        s.deadline = 0;
        await ctx.completeMatch(outcome(s));
      }
      return;
    }
    if (s.phase === "playing") {
      if (now < s.deadline && !solved(s, ctx.players)) return;
      reveal(s, now);
    } else if (now < s.deadline) return;
    else if (s.round < s.settings.rounds) next(s, now);
    else {
      // Completing a matched room removes its game screen immediately. Give
      // everyone a moment to see totals before the platform takes over.
      s.phase = "finished";
      s.deadline = s.matched ? now + 6000 : 0;
    }
    ctx.setState(s);
    ctx.broadcastState();
    if (s.phase === "finished" && !s.matched)
      await ctx.completeMatch(outcome(s));
    else await ctx.persistState();
  },
};
