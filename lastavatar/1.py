import os

# Path of the main folder
main_folder = r"dataset"

# Get only folder names
folder_names = [
    name for name in os.listdir(main_folder)
    if os.path.isdir(os.path.join(main_folder, name))
]

print("Folders inside main folder:")
for folder in folder_names:
    print(folder)